"use server";

import { redirect } from "next/navigation";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { createSession, destroySession, getSession } from "@/lib/session";
import { clientIp } from "@/lib/ip";
import { makePorts } from "@/lib/auth/prismaPorts";
import * as svc from "@/lib/auth/service";
import type { MailResult } from "@/lib/email";

export interface AuthState {
  error?: string;
  fieldErrors?: Partial<Record<"name" | "email" | "password" | "confirm" | "role" | "inviteCode", string[]>>;
  /** Registration or resend succeeded: show "check your inbox". devLink is only set in development with no email provider. */
  sent?: { email: string; devLink?: string; mailError?: string };
  /** Sign-in blocked because the email isn't confirmed yet. */
  needsVerification?: { email: string };
  info?: string;
}

const registerSchema = z.object({
  name: z.string().trim().min(2, "Enter your name").max(80),
  email: z.string().trim().toLowerCase().email("Enter a valid email address").max(200),
  password: z.string().min(8, "Use at least 8 characters").max(128, "Use 128 characters or fewer"),
  role: z.enum(["TEACHER", "STUDENT"], { message: "Choose a role" }),
  inviteCode: z.string().optional(),
});

/** In development with no email provider, show the link on screen so the flow can be tried without Brevo. Never in production. */
const devLink = (mail: MailResult | undefined, link: string | undefined) =>
  mail?.ok && mail.mode === "console" && process.env.NODE_ENV !== "production" ? link : undefined;
const mailProblem = (mail: MailResult | undefined) => (mail && !mail.ok ? "We couldn't send the email just now. Wait a minute and press “Send it again”." : undefined);

/** Only allow same-site relative redirects. */
function safeNext(next: FormDataEntryValue | null) {
  const n = typeof next === "string" ? next : "";
  return n.startsWith("/") && !n.startsWith("//") ? n : "/dashboard";
}

export async function register(_prev: AuthState, formData: FormData): Promise<AuthState> {
  const parsed = registerSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { fieldErrors: parsed.error.flatten().fieldErrors };
  if (formData.get("confirm") !== undefined && formData.get("confirm") !== parsed.data.password) return { fieldErrors: { confirm: ["The two passwords don't match"] } };

  const r = await svc.registerUser(await makePorts(), { ...parsed.data, ip: await clientIp() });
  if (!r.ok) return r.field ? { fieldErrors: { [r.field]: [r.error] } } : { error: r.error };
  return { sent: { email: r.email, devLink: devLink(r.mail, r.link), mailError: mailProblem(r.mail) } };
}

export async function resendVerification(_prev: AuthState, formData: FormData): Promise<AuthState> {
  const email = String(formData.get("email") ?? "");
  const r = await svc.resendVerification(await makePorts(), { email, ip: await clientIp() });
  if (!r.ok) return { error: r.error };
  return { sent: { email, devLink: devLink(r.mail, r.link), mailError: mailProblem(r.mail) }, info: "If that address has an unconfirmed account, a new link is on its way." };
}

export async function login(_prev: AuthState, formData: FormData): Promise<AuthState> {
  const r = await svc.loginUser(await makePorts(), {
    identifier: String(formData.get("email") ?? ""), // an email, or a plain username such as "admin"
    password: String(formData.get("password") ?? ""),
    ip: await clientIp(),
  });
  if (!r.ok) return r.code === "UNVERIFIED" ? { error: r.error, needsVerification: { email: r.email! } } : { error: r.error };

  await createSession({ userId: r.user.id, role: r.user.role }, r.user.sessionVersion);
  redirect(r.user.role === "ADMIN" ? "/admin" : safeNext(formData.get("next")));
}

export async function logout() {
  await destroySession();
  redirect("/login");
}

/** Signs this person out of every device, including this one. */
export async function logoutEverywhere() {
  const session = await getSession();
  if (session) {
    const user = await prisma.user.update({ where: { id: session.userId }, data: { sessionVersion: { increment: 1 } }, select: { name: true } });
    (await makePorts()).audit({ actorId: session.userId, actorName: user.name, action: "auth.logout_everywhere" });
  }
  await destroySession();
  redirect("/login");
}

/* ---------------- email links (verify / forgot / reset) ---------------- */

const ERRORS = { INVALID: "This link isn't valid. Ask for a new one.", EXPIRED: "This link has expired. Ask for a new one.", USED: "This link has already been used.", TAKEN: "That email address is now used by another account." } as const;

export async function confirmEmail(_prev: AuthState, formData: FormData): Promise<AuthState> {
  const r = await svc.confirmEmailToken(await makePorts(), String(formData.get("token") ?? ""));
  if (!r.ok) return { error: ERRORS[r.code] };
  redirect(r.kind === "CHANGE_EMAIL" ? "/account?emailChanged=1" : "/login?verified=1");
}

export async function forgotPassword(_prev: AuthState, formData: FormData): Promise<AuthState> {
  const email = String(formData.get("email") ?? "");
  if (!z.string().email().safeParse(email.trim()).success) return { fieldErrors: { email: ["Enter the email address you registered with"] } };
  const r = await svc.requestPasswordReset(await makePorts(), { email, ip: await clientIp() });
  if (!r.ok) return { error: r.error };
  // Same message whether or not the address has an account, so this page can't be used to find out who is registered.
  return { sent: { email, devLink: devLink(r.mail, r.link), mailError: mailProblem(r.mail) } };
}

export async function resetPassword(_prev: AuthState, formData: FormData): Promise<AuthState> {
  const password = String(formData.get("password") ?? "");
  if (password !== String(formData.get("confirm") ?? "")) return { fieldErrors: { confirm: ["The two passwords don't match"] } };
  const r = await svc.resetPassword(await makePorts(), { token: String(formData.get("token") ?? ""), newPassword: password });
  if (!r.ok) return r.code === "WEAK" ? { fieldErrors: { password: [r.error] } } : { error: r.error };
  redirect("/login?reset=1");
}
