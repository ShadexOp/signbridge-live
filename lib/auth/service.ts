/**
 * Account logic: register, verify email, sign in, reset password, change password/email, delete account.
 *
 * Everything the logic needs from the outside world (database, email, clock, rate limiter) comes in through
 * `Ports`, so it can be tested end to end with in-memory stand-ins (npm run test:auth). The MongoDB
 * implementation of the ports is in lib/auth/prismaPorts.ts; the server actions are thin wrappers around this.
 */
import type { Mail, MailResult } from "@/lib/email";
import type { Limit, LimitResult } from "@/lib/rateLimit";
import { LIMITS, waitMessage } from "@/lib/rateLimit";
import { generateToken, hashToken, TOKEN_TTL_MS, type TokenType } from "@/lib/tokens";
import * as tpl from "@/lib/emailTemplates";

export type Role = "TEACHER" | "STUDENT" | "ADMIN";

export interface UserRecord {
  id: string; email: string; name: string; passwordHash: string; role: Role;
  emailVerified: Date | null; sessionVersion: number;
}
export interface TokenRecord { id: string; userId: string; type: TokenType; tokenHash: string; expiresAt: Date; usedAt: Date | null; newEmail: string | null }

export interface Ports {
  users: {
    findByEmail(email: string): Promise<UserRecord | null>;
    findById(id: string): Promise<UserRecord | null>;
    create(d: { email: string; name: string; passwordHash: string; role: Role }): Promise<UserRecord>;
    update(id: string, d: Partial<{ email: string; name: string; passwordHash: string; emailVerified: Date | null; lastLoginAt: Date }>): Promise<UserRecord>;
    bumpSessions(id: string): Promise<UserRecord>;
    remove(id: string): Promise<void>;
  };
  tokens: {
    create(d: { userId: string; type: TokenType; tokenHash: string; expiresAt: Date; newEmail?: string }): Promise<void>;
    deleteUnused(userId: string, type: TokenType): Promise<void>;
    findByHash(hash: string): Promise<TokenRecord | null>;
    /** Atomic: resolves true only for the one caller that actually flipped it from unused to used. */
    markUsed(id: string, at: Date): Promise<boolean>;
  };
  sendMail(m: Mail): Promise<MailResult>;
  rateLimit(key: string, l: Limit): LimitResult;
  audit(e: { actorId?: string | null; actorName?: string | null; action: string; target?: string | null; detail?: string | null }): Promise<void>;
  hashPassword(pw: string): Promise<string>;
  checkPassword(pw: string, hash: string): Promise<boolean>;
  now(): Date;
  appUrl: string;
  teacherInviteCode?: string;
}

/* ------------------------------ helpers ------------------------------ */

const COMMON = new Set(["password", "password1", "12345678", "123456789", "1234567890", "qwertyui", "qwerty123", "iloveyou", "11111111", "abc12345", "letmein1", "welcome1"]);

/** Returns a message if the password isn't acceptable, or null if it is. */
export function validatePassword(pw: string, email = ""): string | null {
  if (pw.length < 8) return "Use at least 8 characters";
  if (pw.length > 128) return "Use 128 characters or fewer";
  if (COMMON.has(pw.toLowerCase())) return "That password is too common. Pick something less guessable";
  const local = email.split("@")[0]?.toLowerCase();
  if (local && local.length >= 4 && pw.toLowerCase().includes(local)) return "Your password shouldn't contain your email name";
  return null;
}

export const normalizeEmail = (e: string) => e.trim().toLowerCase();

async function issueToken(ports: Ports, user: UserRecord, type: TokenType, newEmail?: string): Promise<string> {
  await ports.tokens.deleteUnused(user.id, type); // only the newest link works
  const raw = generateToken();
  await ports.tokens.create({ userId: user.id, type, tokenHash: hashToken(raw), expiresAt: new Date(ports.now().getTime() + TOKEN_TTL_MS[type]), newEmail });
  return raw;
}

type TokenCheck = { ok: true; token: TokenRecord; user: UserRecord } | { ok: false; code: "INVALID" | "EXPIRED" | "USED" };

async function checkToken(ports: Ports, raw: string, types: TokenType[]): Promise<TokenCheck> {
  if (!raw || raw.length > 200) return { ok: false, code: "INVALID" };
  const token = await ports.tokens.findByHash(hashToken(raw));
  if (!token || !types.includes(token.type)) return { ok: false, code: "INVALID" };
  if (token.usedAt) return { ok: false, code: "USED" };
  if (token.expiresAt.getTime() < ports.now().getTime()) return { ok: false, code: "EXPIRED" };
  const user = await ports.users.findById(token.userId);
  if (!user) return { ok: false, code: "INVALID" };
  return { ok: true, token, user };
}

let dummyHash: Promise<string> | undefined;

/* ------------------------------ register ------------------------------ */

export type RegisterResult =
  | { ok: true; email: string; mail: MailResult; link: string }
  | { ok: false; field?: "email" | "password" | "inviteCode"; error: string };

export async function registerUser(ports: Ports, input: { name: string; email: string; password: string; role: "TEACHER" | "STUDENT"; inviteCode?: string; ip: string }): Promise<RegisterResult> {
  const rl = ports.rateLimit(`register:${input.ip}`, LIMITS.register);
  if (!rl.ok) return { ok: false, error: waitMessage(rl) };

  const email = normalizeEmail(input.email);
  const pwProblem = validatePassword(input.password, email);
  if (pwProblem) return { ok: false, field: "password", error: pwProblem };
  if (input.role === "TEACHER" && ports.teacherInviteCode && input.inviteCode?.trim() !== ports.teacherInviteCode) {
    return { ok: false, field: "inviteCode", error: "That teacher invite code is not valid" };
  }

  let user = await ports.users.findByEmail(email);
  if (user && user.emailVerified) return { ok: false, field: "email", error: "An account with this email already exists. Try signing in." };
  if (!user) {
    user = await ports.users.create({ email, name: input.name.trim(), passwordHash: await ports.hashPassword(input.password), role: input.role });
    await ports.audit({ actorId: user.id, actorName: user.name, action: "auth.register", target: email });
  }
  // An unverified account that registers again (lost the email?) simply gets a fresh link.

  const raw = await issueToken(ports, user, "VERIFY_EMAIL");
  const link = `${ports.appUrl}/verify?token=${raw}`;
  const mail = await ports.sendMail({ to: { email, name: user.name }, ...tpl.verifyEmail(user.name, link) });
  return { ok: true, email, mail, link };
}

export async function resendVerification(ports: Ports, input: { email: string; ip: string }): Promise<{ ok: boolean; error?: string; link?: string; mail?: MailResult }> {
  const email = normalizeEmail(input.email);
  const rl = ports.rateLimit(`resend:${email}`, LIMITS.resend);
  const rlIp = ports.rateLimit(`resend-ip:${input.ip}`, { limit: 12, windowMs: 60 * 60_000 });
  if (!rl.ok || !rlIp.ok) return { ok: false, error: waitMessage(rl.ok ? rlIp : rl) };

  const user = await ports.users.findByEmail(email);
  if (!user || user.emailVerified) return { ok: true }; // say nothing about which addresses exist
  const raw = await issueToken(ports, user, "VERIFY_EMAIL");
  const link = `${ports.appUrl}/verify?token=${raw}`;
  const mail = await ports.sendMail({ to: { email, name: user.name }, ...tpl.verifyEmail(user.name, link) });
  return { ok: true, link, mail };
}

/** Looks at a link without using it, so a page can say "expired" before asking the person to do anything. */
export async function peekToken(ports: Ports, raw: string, types: TokenType[]): Promise<{ ok: true; kind: TokenType } | { ok: false; code: "INVALID" | "EXPIRED" | "USED" }> {
  const c = await checkToken(ports, raw, types);
  return c.ok ? { ok: true, kind: c.token.type } : { ok: false, code: c.code };
}

/* ------------------------------ verify ------------------------------ */

export type ConfirmResult = { ok: true; kind: "VERIFY_EMAIL" | "CHANGE_EMAIL"; user: UserRecord } | { ok: false; code: "INVALID" | "EXPIRED" | "USED" | "TAKEN" };

export async function confirmEmailToken(ports: Ports, raw: string): Promise<ConfirmResult> {
  const check = await checkToken(ports, raw, ["VERIFY_EMAIL", "CHANGE_EMAIL"]);
  if (!check.ok) return check;
  const { token, user } = check;

  if (token.type === "CHANGE_EMAIL") {
    const newEmail = token.newEmail ? normalizeEmail(token.newEmail) : "";
    const owner = newEmail ? await ports.users.findByEmail(newEmail) : null;
    if (!newEmail || (owner && owner.id !== user.id)) return { ok: false, code: "TAKEN" };
    if (!(await ports.tokens.markUsed(token.id, ports.now()))) return { ok: false, code: "USED" };
    const updated = await ports.users.update(user.id, { email: newEmail, emailVerified: ports.now() });
    await ports.audit({ actorId: user.id, actorName: user.name, action: "auth.email_changed", target: newEmail });
    return { ok: true, kind: "CHANGE_EMAIL", user: updated };
  }

  if (!(await ports.tokens.markUsed(token.id, ports.now()))) return { ok: false, code: "USED" };
  const updated = await ports.users.update(user.id, { emailVerified: ports.now() });
  await ports.audit({ actorId: user.id, actorName: user.name, action: "auth.email_verified", target: user.email });
  await ports.sendMail({ to: { email: user.email, name: user.name }, ...tpl.welcome(user.name, `${ports.appUrl}/login`) }); // nice to have; a failure here doesn't matter
  return { ok: true, kind: "VERIFY_EMAIL", user: updated };
}

/* ------------------------------ sign in ------------------------------ */

export type LoginResult =
  | { ok: true; user: UserRecord }
  | { ok: false; code: "INVALID" | "UNVERIFIED" | "RATE_LIMITED"; error: string; email?: string };

export async function loginUser(ports: Ports, input: { identifier: string; password: string; ip: string }): Promise<LoginResult> {
  const id = normalizeEmail(input.identifier);
  const rlIp = ports.rateLimit(`login-ip:${input.ip}`, { limit: 30, windowMs: 10 * 60_000 });
  const rlId = ports.rateLimit(`login:${id}`, LIMITS.login);
  if (!rlIp.ok || !rlId.ok) return { ok: false, code: "RATE_LIMITED", error: waitMessage(rlId.ok ? rlIp : rlId) };

  const user = await ports.users.findByEmail(id);
  // Always do one password comparison, so response time doesn't reveal whether the account exists.
  dummyHash ??= ports.hashPassword("not-a-real-password");
  const ok = await ports.checkPassword(input.password, user?.passwordHash ?? (await dummyHash));
  if (!user || !ok) {
    await ports.audit({ action: "auth.login_failed", target: id });
    return { ok: false, code: "INVALID", error: "Email or password is incorrect" };
  }
  if (!user.emailVerified && user.role !== "ADMIN") {
    return { ok: false, code: "UNVERIFIED", email: user.email, error: "Please confirm your email address first. We sent you a link when you registered." };
  }

  await ports.users.update(user.id, { lastLoginAt: ports.now() });
  await ports.audit({ actorId: user.id, actorName: user.name, action: "auth.login" });
  return { ok: true, user };
}

/* ------------------------------ forgot / reset ------------------------------ */

export async function requestPasswordReset(ports: Ports, input: { email: string; ip: string }): Promise<{ ok: boolean; error?: string; link?: string; mail?: MailResult }> {
  const email = normalizeEmail(input.email);
  const rl = ports.rateLimit(`forgot:${email}`, LIMITS.forgot);
  const rlIp = ports.rateLimit(`forgot-ip:${input.ip}`, { limit: 12, windowMs: 60 * 60_000 });
  if (!rl.ok || !rlIp.ok) return { ok: false, error: waitMessage(rl.ok ? rlIp : rl) };

  const user = await ports.users.findByEmail(email);
  if (!user || user.role === "ADMIN" && !user.email.includes("@")) return { ok: true }; // unknown address, or the username-only admin: same reply either way
  const raw = await issueToken(ports, user, "RESET_PASSWORD");
  const link = `${ports.appUrl}/reset-password?token=${raw}`;
  const mail = await ports.sendMail({ to: { email, name: user.name }, ...tpl.resetPassword(user.name, link) });
  await ports.audit({ actorId: user.id, actorName: user.name, action: "auth.reset_requested" });
  return { ok: true, link, mail };
}

/** Checks a reset link without using it, so the page can say "expired" before asking for a new password. */
export async function checkResetToken(ports: Ports, raw: string): Promise<{ ok: boolean; code?: "INVALID" | "EXPIRED" | "USED" }> {
  const c = await checkToken(ports, raw, ["RESET_PASSWORD"]);
  return c.ok ? { ok: true } : { ok: false, code: c.code };
}

export type ResetResult = { ok: true } | { ok: false; code: "INVALID" | "EXPIRED" | "USED" | "WEAK"; error: string };

export async function resetPassword(ports: Ports, input: { token: string; newPassword: string }): Promise<ResetResult> {
  const check = await checkToken(ports, input.token, ["RESET_PASSWORD"]);
  if (!check.ok) return { ok: false, code: check.code, error: check.code === "EXPIRED" ? "This link has expired. Request a new one." : check.code === "USED" ? "This link has already been used. Request a new one if you still need to reset." : "This link isn't valid. Request a new one." };
  const weak = validatePassword(input.newPassword, check.user.email);
  if (weak) return { ok: false, code: "WEAK", error: weak };

  if (!(await ports.tokens.markUsed(check.token.id, ports.now()))) return { ok: false, code: "USED", error: "This link has already been used." };
  await ports.users.update(check.user.id, { passwordHash: await ports.hashPassword(input.newPassword), emailVerified: check.user.emailVerified ?? ports.now() }); // clicking the emailed link also proves the address
  await ports.users.bumpSessions(check.user.id); // sign out every device
  await ports.audit({ actorId: check.user.id, actorName: check.user.name, action: "auth.password_reset" });
  await ports.sendMail({ to: { email: check.user.email, name: check.user.name }, ...tpl.passwordChanged(check.user.name) });
  return { ok: true };
}

/* ------------------------------ signed in: account changes ------------------------------ */

export async function changePassword(ports: Ports, input: { userId: string; current: string; next: string }): Promise<{ ok: true; sessionVersion: number } | { ok: false; field: "current" | "next"; error: string }> {
  const user = await ports.users.findById(input.userId);
  if (!user) return { ok: false, field: "current", error: "Account not found" };
  const rl = ports.rateLimit(`pwchange:${user.id}`, { limit: 6, windowMs: 15 * 60_000 });
  if (!rl.ok) return { ok: false, field: "current", error: waitMessage(rl) };
  if (!(await ports.checkPassword(input.current, user.passwordHash))) return { ok: false, field: "current", error: "That isn't your current password" };
  const weak = validatePassword(input.next, user.email);
  if (weak) return { ok: false, field: "next", error: weak };
  if (input.next === input.current) return { ok: false, field: "next", error: "Choose a password you haven't used here" };

  await ports.users.update(user.id, { passwordHash: await ports.hashPassword(input.next) });
  const bumped = await ports.users.bumpSessions(user.id); // other devices are signed out; the caller re-issues this device's session
  await ports.audit({ actorId: user.id, actorName: user.name, action: "auth.password_changed" });
  if (user.email.includes("@")) await ports.sendMail({ to: { email: user.email, name: user.name }, ...tpl.passwordChanged(user.name) });
  return { ok: true, sessionVersion: bumped.sessionVersion };
}

export async function requestEmailChange(ports: Ports, input: { userId: string; password: string; newEmail: string }): Promise<{ ok: true; link: string; mail: MailResult } | { ok: false; field: "password" | "email"; error: string }> {
  const user = await ports.users.findById(input.userId);
  if (!user) return { ok: false, field: "password", error: "Account not found" };
  if (!(await ports.checkPassword(input.password, user.passwordHash))) return { ok: false, field: "password", error: "That isn't your current password" };
  const newEmail = normalizeEmail(input.newEmail);
  if (newEmail === user.email) return { ok: false, field: "email", error: "That is already your email address" };
  if (await ports.users.findByEmail(newEmail)) return { ok: false, field: "email", error: "Another account already uses that address" };
  const rl = ports.rateLimit(`emailchange:${user.id}`, { limit: 4, windowMs: 60 * 60_000 });
  if (!rl.ok) return { ok: false, field: "email", error: waitMessage(rl) };

  const raw = await issueToken(ports, user, "CHANGE_EMAIL", newEmail);
  const link = `${ports.appUrl}/verify?token=${raw}`;
  const mail = await ports.sendMail({ to: { email: newEmail, name: user.name }, ...tpl.confirmNewEmail(user.name, link) });
  return { ok: true, link, mail };
}

export async function deleteAccount(ports: Ports, input: { userId: string; password: string }): Promise<{ ok: true } | { ok: false; error: string }> {
  const user = await ports.users.findById(input.userId);
  if (!user) return { ok: false, error: "Account not found" };
  if (user.role === "ADMIN") return { ok: false, error: "The administrator account can't be deleted here." };
  if (!(await ports.checkPassword(input.password, user.passwordHash))) return { ok: false, error: "That isn't your current password" };
  await ports.audit({ actorId: user.id, actorName: user.name, action: "auth.account_deleted", target: user.email });
  await ports.users.remove(user.id);
  return { ok: true };
}
