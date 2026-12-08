import "server-only";
import { cache } from "react";
import { SignJWT, jwtVerify } from "jose";
import { cookies } from "next/headers";
import { prisma } from "@/lib/db";
import { isId } from "@/lib/ids";

export type Role = "TEACHER" | "STUDENT" | "ADMIN";
export interface Session {
  userId: string;
  role: Role;
}

export const SESSION_COOKIE = "session";
const MAX_AGE_SECONDS = 60 * 60 * 8;

function secret() {
  const s = process.env.SESSION_SECRET;
  if (!s || s.length < 16) throw new Error("SESSION_SECRET must be set to at least 16 characters (see .env.example).");
  return new TextEncoder().encode(s);
}

/**
 * Create a signed, httpOnly session cookie. `sv` is the user's sessionVersion: changing a password or pressing
 * "sign out everywhere" bumps it, which instantly invalidates every cookie issued before.
 */
export async function createSession(session: Session, sv: number) {
  const token = await new SignJWT({ userId: session.userId, role: session.role, sv })
    .setProtectedHeader({ alg: "HS256" })
    .setIssuedAt()
    .setExpirationTime(`${MAX_AGE_SECONDS}s`)
    .sign(secret());

  (await cookies()).set(SESSION_COOKIE, token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: MAX_AGE_SECONDS,
  });
}

// One database lookup per request, however many components ask who is signed in.
const loadUser = cache(async (id: string) => prisma.user.findUnique({ where: { id }, select: { role: true, sessionVersion: true } }));

/** Fast JWT-only check (no database lookup) for high-frequency endpoints that pair with short-lived access caches. */
export async function getSessionPayload(): Promise<Session | null> {
  const token = (await cookies()).get(SESSION_COOKIE)?.value;
  if (!token) return null;
  try {
    const { payload } = await jwtVerify(token, secret());
    const userId = String(payload.userId);
    const role = String(payload.role) as Role;
    if (!isId(userId) || !["TEACHER", "STUDENT", "ADMIN"].includes(role)) return null;
    return { userId, role };
  } catch {
    return null;
  }
}

/**
 * The signed-in person, or null. The cookie must be valid AND match the user's current sessionVersion, and the
 * role always comes from the database, so an admin changing someone's role takes effect immediately.
 */
export async function getSession(): Promise<Session | null> {
  const token = (await cookies()).get(SESSION_COOKIE)?.value;
  if (!token) return null;
  try {
    const { payload } = await jwtVerify(token, secret());
    const userId = String(payload.userId);
    if (!isId(userId)) return null;
    const user = await loadUser(userId);
    if (!user || user.sessionVersion !== Number(payload.sv ?? -1)) return null;
    return { userId, role: user.role as Role };
  } catch (e) {
    // Bad or expired cookie: signed out. A database problem is logged and also treated as signed out, so public pages still load.
    if (!(e instanceof Error && /JW[ST]|signature|expired|Invalid Compact/i.test(e.name + e.message))) console.error("[session] lookup failed:", e instanceof Error ? e.message : e);
    return null;
  }
}

export async function destroySession() {
  (await cookies()).delete(SESSION_COOKIE);
}
