// Run with: npm run test:auth
// Exercises the real account logic end to end (real bcrypt, real tokens, real rate limiter) against in-memory
// stand-ins for the database, email and clock.
import assert from "node:assert/strict";
import bcrypt from "bcryptjs";
import * as svc from "../lib/auth/service";
import type { Ports, UserRecord, TokenRecord } from "../lib/auth/service";
import { rateLimit, resetRateLimits } from "../lib/rateLimit";
import { hashToken } from "../lib/tokens";
import { sendEmail, type Mail } from "../lib/email";
import { escapeHtml, verifyEmail } from "../lib/emailTemplates";

/* ---- in-memory world ---- */
let clock = new Date("2026-01-10T10:00:00Z");
const users = new Map<string, UserRecord & { lastLoginAt?: Date }>();
const tokens = new Map<string, TokenRecord>();
const outbox: Mail[] = [];
const audits: string[] = [];
let seq = 0;

const ports: Ports = {
  users: {
    findByEmail: async (e) => [...users.values()].find((u) => u.email === e) ?? null,
    findById: async (id) => users.get(id) ?? null,
    create: async (d) => { const u = { id: `u${++seq}`, ...d, emailVerified: null, sessionVersion: 0 }; users.set(u.id, u); return u; },
    update: async (id, d) => { const u = users.get(id)!; Object.assign(u, d); return u; },
    bumpSessions: async (id) => { const u = users.get(id)!; u.sessionVersion++; return u; },
    remove: async (id) => { users.delete(id); for (const [k, t] of tokens) if (t.userId === id) tokens.delete(k); },
  },
  tokens: {
    create: async (d) => { const t: TokenRecord = { id: `t${++seq}`, userId: d.userId, type: d.type, tokenHash: d.tokenHash, expiresAt: d.expiresAt, usedAt: null, newEmail: d.newEmail ?? null }; tokens.set(t.id, t); },
    deleteUnused: async (userId, type) => { for (const [k, t] of tokens) if (t.userId === userId && t.type === type && !t.usedAt) tokens.delete(k); },
    findByHash: async (h) => [...tokens.values()].find((t) => t.tokenHash === h) ?? null,
    markUsed: async (id, at) => { const t = tokens.get(id)!; if (t.usedAt) return false; t.usedAt = at; return true; }, // check-and-set, like updateMany(where usedAt null)
  },
  sendMail: async (m) => { outbox.push(m); return { ok: true, mode: "console" }; },
  rateLimit: (k, l) => rateLimit(k, l, clock.getTime()),
  audit: async (e) => { audits.push(e.action); },
  hashPassword: (pw) => bcrypt.hash(pw, 4), // low cost only to keep the test fast
  checkPassword: (pw, h) => bcrypt.compare(pw, h),
  now: () => clock,
  appUrl: "https://app.test",
};
const reset = () => { users.clear(); tokens.clear(); outbox.length = 0; audits.length = 0; resetRateLimits(); clock = new Date("2026-01-10T10:00:00Z"); };
const advance = (ms: number) => { clock = new Date(clock.getTime() + ms); };
const tokenFrom = (m: Mail) => m.text.match(/token=([\w-]+)/)![1];
const MIN = 60_000, HOUR = 60 * MIN;
const reg = (o: Partial<Parameters<typeof svc.registerUser>[1]> = {}) => svc.registerUser(ports, { name: "Asha Rao", email: "Asha@Example.com", password: "correct horse 9", role: "STUDENT", ip: "1.1.1.1", ...o });

async function main() {
  /* register -> verify -> login */
  reset();
  let r = await reg();
  assert.ok(r.ok); assert.equal(r.email, "asha@example.com", "email is normalised");
  assert.equal(users.size, 1); assert.equal([...users.values()][0].emailVerified, null, "new accounts start unverified");
  assert.equal(outbox.length, 1); assert.equal(outbox[0].to.email, "asha@example.com");
  const raw = tokenFrom(outbox[0]);
  assert.ok(outbox[0].html.includes(`https://app.test/verify?token=${raw}`), "html and text carry the same link");
  assert.ok(![...tokens.values()].some((t) => JSON.stringify(t).includes(raw)), "the raw token is never stored, only its hash");
  assert.ok([...tokens.values()].some((t) => t.tokenHash === hashToken(raw)));

  let l = await svc.loginUser(ports, { identifier: "asha@example.com", password: "correct horse 9", ip: "1.1.1.1" });
  assert.ok(!l.ok && l.code === "UNVERIFIED", "can't sign in before verifying");
  const bad = await svc.loginUser(ports, { identifier: "asha@example.com", password: "nope nope nope", ip: "1.1.1.1" });
  const ghost = await svc.loginUser(ports, { identifier: "nobody@example.com", password: "whatever 123", ip: "1.1.1.1" });
  assert.ok(!bad.ok && !ghost.ok && bad.error === ghost.error, "wrong password and unknown account look identical");

  const c1 = await svc.confirmEmailToken(ports, raw);
  assert.ok(c1.ok && c1.user.emailVerified, "link verifies the account");
  assert.equal(outbox.length, 2, "welcome email sent");
  const c2 = await svc.confirmEmailToken(ports, raw);
  assert.ok(!c2.ok && c2.code === "USED", "a link works once");
  l = await svc.loginUser(ports, { identifier: "ASHA@example.com ", password: "correct horse 9", ip: "1.1.1.1" });
  assert.ok(l.ok, "signs in after verifying (case and spaces ignored)");
  assert.ok(audits.includes("auth.register") && audits.includes("auth.email_verified") && audits.includes("auth.login") && audits.includes("auth.login_failed"));

  /* expiry, resend, replace */
  reset(); await reg(); const a = tokenFrom(outbox[0]);
  advance(25 * HOUR);
  const exp = await svc.confirmEmailToken(ports, a); assert.ok(!exp.ok && exp.code === "EXPIRED", "verification link expires after 24h");
  const rs = await svc.resendVerification(ports, { email: "asha@example.com", ip: "1.1.1.1" }); assert.ok(rs.ok);
  const b = tokenFrom(outbox[outbox.length - 1]); assert.notEqual(a, b);
  const old = await svc.confirmEmailToken(ports, a); assert.ok(!old.ok, "the older link stops working once a new one is sent");
  assert.ok((await svc.confirmEmailToken(ports, b)).ok);
  const silent = await svc.resendVerification(ports, { email: "unknown@example.com", ip: "1.1.1.1" });
  assert.ok(silent.ok && !silent.link, "resend for an unknown address reveals nothing and sends nothing");

  /* duplicate registrations, invite code, weak password */
  reset(); await reg(); const again = await reg(); assert.ok(again.ok && users.size === 1, "re-registering an unverified address re-sends the link, no duplicate");
  await svc.confirmEmailToken(ports, tokenFrom(outbox[outbox.length - 1]));
  const dup = await reg(); assert.ok(!dup.ok && dup.field === "email", "verified address can't register twice");
  const weak = await reg({ email: "x@example.com", password: "password1" }); assert.ok(!weak.ok && weak.field === "password");
  const invited = await svc.registerUser({ ...ports, teacherInviteCode: "SECRET" }, { name: "T", email: "t@example.com", password: "teacher pass 7", role: "TEACHER", ip: "2.2.2.2" });
  assert.ok(!invited.ok && invited.field === "inviteCode", "teacher registration needs the invite code when one is set");
  const invited2 = await svc.registerUser({ ...ports, teacherInviteCode: "SECRET" }, { name: "T", email: "t@example.com", password: "teacher pass 7", role: "TEACHER", ip: "2.2.2.2", inviteCode: "SECRET" });
  assert.ok(invited2.ok);

  /* password reset */
  reset(); await reg(); await svc.confirmEmailToken(ports, tokenFrom(outbox[0])); outbox.length = 0;
  const unknown = await svc.requestPasswordReset(ports, { email: "nobody@example.com", ip: "3.3.3.3" });
  assert.ok(unknown.ok && outbox.length === 0, "unknown address: same answer, no email");
  await svc.requestPasswordReset(ports, { email: "asha@example.com", ip: "3.3.3.3" });
  assert.equal(outbox.length, 1); const rt = tokenFrom(outbox[0]);
  assert.ok((await svc.checkResetToken(ports, rt)).ok);
  const w = await svc.resetPassword(ports, { token: rt, newPassword: "short" }); assert.ok(!w.ok && w.code === "WEAK");
  assert.ok((await svc.checkResetToken(ports, rt)).ok, "a rejected weak password doesn't burn the link");
  const sv0 = [...users.values()][0].sessionVersion;
  const done = await svc.resetPassword(ports, { token: rt, newPassword: "brand new passphrase 1" }); assert.ok(done.ok);
  assert.equal([...users.values()][0].sessionVersion, sv0 + 1, "reset signs out every device");
  assert.ok(!(await svc.loginUser(ports, { identifier: "asha@example.com", password: "correct horse 9", ip: "3.3.3.3" })).ok, "old password no longer works");
  assert.ok((await svc.loginUser(ports, { identifier: "asha@example.com", password: "brand new passphrase 1", ip: "3.3.3.3" })).ok);
  const reuse = await svc.resetPassword(ports, { token: rt, newPassword: "another passphrase 2" }); assert.ok(!reuse.ok && reuse.code === "USED");
  await svc.requestPasswordReset(ports, { email: "asha@example.com", ip: "3.3.3.3" }); const rt2 = tokenFrom(outbox[outbox.length - 1]);
  advance(61 * MIN); const late = await svc.resetPassword(ports, { token: rt2, newPassword: "yet another one 3" });
  assert.ok(!late.ok && late.code === "EXPIRED", "reset links expire after 1 hour");

  /* only one of two simultaneous clicks wins */
  reset(); await reg(); const rc = tokenFrom(outbox[0]);
  const both = await Promise.all([svc.confirmEmailToken(ports, rc), svc.confirmEmailToken(ports, rc)]);
  assert.equal(both.filter((x) => x.ok).length, 1, "a token can only be redeemed once even under a race");

  /* brute force */
  reset(); await reg(); await svc.confirmEmailToken(ports, tokenFrom(outbox[0]));
  let blocked = 0; for (let i = 0; i < 10; i++) { const x = await svc.loginUser(ports, { identifier: "asha@example.com", password: `guess${i} guess`, ip: `9.9.9.${i}` }); if (!x.ok && x.code === "RATE_LIMITED") blocked++; }
  assert.ok(blocked >= 2, "repeated wrong passwords get rate limited");
  const stillBlocked = await svc.loginUser(ports, { identifier: "asha@example.com", password: "correct horse 9", ip: "9.9.9.99" });
  assert.ok(!stillBlocked.ok && stillBlocked.code === "RATE_LIMITED", "even the right password waits out the lock");
  advance(11 * MIN);
  assert.ok((await svc.loginUser(ports, { identifier: "asha@example.com", password: "correct horse 9", ip: "9.9.9.99" })).ok, "the lock lifts after the window");

  /* signed-in changes */
  reset(); await reg(); await svc.confirmEmailToken(ports, tokenFrom(outbox[0])); outbox.length = 0; const uid = [...users.values()][0].id;
  const cp1 = await svc.changePassword(ports, { userId: uid, current: "wrong one 12", next: "fresh passphrase 5" }); assert.ok(!cp1.ok && cp1.field === "current");
  const cp2 = await svc.changePassword(ports, { userId: uid, current: "correct horse 9", next: "correct horse 9" }); assert.ok(!cp2.ok && cp2.field === "next");
  const cp3 = await svc.changePassword(ports, { userId: uid, current: "correct horse 9", next: "fresh passphrase 5" }); assert.ok(cp3.ok && cp3.sessionVersion === 1);
  assert.ok(outbox.some((m) => m.subject.includes("password was changed")), "a notice goes to the account's address");

  outbox.length = 0;
  const e1 = await svc.requestEmailChange(ports, { userId: uid, password: "bad bad bad 1", newEmail: "new@example.com" }); assert.ok(!e1.ok && e1.field === "password");
  const e2 = await svc.requestEmailChange(ports, { userId: uid, password: "fresh passphrase 5", newEmail: "New@Example.com" }); assert.ok(e2.ok);
  assert.equal(outbox[0].to.email, "new@example.com", "the confirmation goes to the NEW address");
  assert.equal([...users.values()][0].email, "asha@example.com", "the address doesn't change until it is confirmed");
  const ec = await svc.confirmEmailToken(ports, tokenFrom(outbox[0])); assert.ok(ec.ok && ec.kind === "CHANGE_EMAIL");
  assert.equal([...users.values()][0].email, "new@example.com");
  await reg({ email: "other@example.com" }); await svc.confirmEmailToken(ports, tokenFrom(outbox[outbox.length - 1]));
  const taken = await svc.requestEmailChange(ports, { userId: uid, password: "fresh passphrase 5", newEmail: "other@example.com" }); assert.ok(!taken.ok && taken.field === "email");

  /* delete account */
  const d1 = await svc.deleteAccount(ports, { userId: uid, password: "wrong wrong 1" }); assert.ok(!d1.ok);
  const d2 = await svc.deleteAccount(ports, { userId: uid, password: "fresh passphrase 5" }); assert.ok(d2.ok && !users.has(uid));
  users.set("adm", { id: "adm", email: "admin", name: "Administrator", passwordHash: await bcrypt.hash("Meow@123", 4), role: "ADMIN", emailVerified: null, sessionVersion: 0 });
  assert.ok((await svc.loginUser(ports, { identifier: "admin", password: "Meow@123", ip: "4.4.4.4" })).ok, "the seeded admin signs in without an email check");
  assert.ok(!(await svc.deleteAccount(ports, { userId: "adm", password: "Meow@123" })).ok, "the admin account can't be deleted");
  const noreset = await svc.requestPasswordReset(ports, { email: "admin", ip: "4.4.4.4" }); assert.ok(noreset.ok && !noreset.link, "no reset email for the username-only admin");

  /* password rules */
  assert.equal(svc.validatePassword("abc"), "Use at least 8 characters");
  assert.ok(svc.validatePassword("Password1"));
  assert.ok(svc.validatePassword("asha.rao.is.here", "asha.rao@example.com"), "can't contain your own email name");
  assert.equal(svc.validatePassword("a long unusual passphrase"), null);

  /* emails */
  assert.ok(!verifyEmail('<img src=x onerror=alert(1)>', "https://a.test").html.includes("<img"), "names are HTML-escaped in emails");
  assert.equal(escapeHtml(`<a href="x">&'`), "&lt;a href=&quot;x&quot;&gt;&amp;&#39;");

  const calls: { url: string; init: RequestInit }[] = [];
  const fakeFetch = (status: number, body: unknown = {}) => (async (url: string, init: RequestInit) => { calls.push({ url, init }); return new Response(JSON.stringify(body), { status }); }) as unknown as typeof fetch;
  const mail: Mail = { to: { email: "a@b.com", name: "A" }, subject: "S", html: "<p>h</p>", text: "t" };
  delete process.env.BREVO_API_KEY;
  assert.deepEqual(await sendEmail(mail), { ok: true, mode: "console" }, "no API key: printed to the console");
  process.env.BREVO_API_KEY = "test-key";
  const noSender = await sendEmail(mail, fakeFetch(201)); assert.ok(!noSender.ok && /BREVO_SENDER_EMAIL/.test(noSender.error));
  process.env.BREVO_SENDER_EMAIL = "noreply@school.test";
  assert.deepEqual(await sendEmail(mail, fakeFetch(201, { messageId: "x" })), { ok: true, mode: "brevo" });
  const sent = calls[0]; const hdr = sent.init.headers as Record<string, string>; const body = JSON.parse(sent.init.body as string);
  assert.equal(sent.url, "https://api.brevo.com/v3/smtp/email"); assert.equal(hdr["api-key"], "test-key");
  assert.deepEqual(body.sender, { email: "noreply@school.test", name: "Classroom Captions" }); assert.deepEqual(body.to, [{ email: "a@b.com", name: "A" }]);
  assert.equal(body.htmlContent, "<p>h</p>"); assert.equal(body.textContent, "t"); assert.equal(body.subject, "S");
  const unauth = await sendEmail(mail, fakeFetch(401, { message: "Key not found" })); assert.ok(!unauth.ok && /API key/.test(unauth.error));
  const badSender = await sendEmail(mail, fakeFetch(400, { message: "sender is not valid" })); assert.ok(!badSender.ok && /sender is not valid/.test(badSender.error));
  const down = await sendEmail(mail, (async () => { throw new Error("ECONNRESET"); }) as unknown as typeof fetch); assert.ok(!down.ok && /ECONNRESET/.test(down.error));
  delete process.env.BREVO_API_KEY; delete process.env.BREVO_SENDER_EMAIL;

  console.log("auth service + email: all tests passed");
}
main().catch((e) => { console.error(e); process.exit(1); });
