"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { audit } from "@/lib/audit";
import { createSession, destroySession, getSession } from "@/lib/session";
import { makePorts } from "@/lib/auth/prismaPorts";
import * as svc from "@/lib/auth/service";

export interface AccountState {
  ok?: boolean;
  message?: string;
  fieldErrors?: Partial<Record<"name" | "current" | "next" | "confirm" | "email" | "password", string[]>>;
  devLink?: string;
}

async function requireUser() {
  const session = await getSession();
  if (!session) redirect("/login");
  return session;
}

const devOnly = (mode: string | undefined, link: string) => (mode === "console" && process.env.NODE_ENV !== "production" ? link : undefined);

export async function updateName(_prev: AccountState, formData: FormData): Promise<AccountState> {
  const session = await requireUser();
  const name = z.string().trim().min(2, "Enter your name").max(80).safeParse(formData.get("name"));
  if (!name.success) return { fieldErrors: { name: [name.error.issues[0].message] } };
  await prisma.user.update({ where: { id: session.userId }, data: { name: name.data } });
  revalidatePath("/", "layout"); // the name appears in the navigation bar
  return { ok: true, message: "Name updated." };
}

export async function changePasswordAction(_prev: AccountState, formData: FormData): Promise<AccountState> {
  const session = await requireUser();
  const next = String(formData.get("next") ?? "");
  if (next !== String(formData.get("confirm") ?? "")) return { fieldErrors: { confirm: ["The two passwords don't match"] } };
  const r = await svc.changePassword(await makePorts(), { userId: session.userId, current: String(formData.get("current") ?? ""), next });
  if (!r.ok) return { fieldErrors: { [r.field]: [r.error] } };
  await createSession(session, r.sessionVersion); // keep THIS device signed in; every other device was just signed out
  return { ok: true, message: "Password changed. You were signed out on your other devices." };
}

export async function changeEmailAction(_prev: AccountState, formData: FormData): Promise<AccountState> {
  const session = await requireUser();
  const email = z.string().trim().toLowerCase().email("Enter a valid email address").safeParse(formData.get("email"));
  if (!email.success) return { fieldErrors: { email: [email.error.issues[0].message] } };
  const r = await svc.requestEmailChange(await makePorts(), { userId: session.userId, password: String(formData.get("password") ?? ""), newEmail: email.data });
  if (!r.ok) return { fieldErrors: { [r.field]: [r.error] } };
  return { ok: true, message: `We sent a confirmation link to ${email.data}. Your address changes once you click it.`, devLink: devOnly(r.mail.ok ? r.mail.mode : undefined, r.link) };
}

export async function deleteAccountAction(_prev: AccountState, formData: FormData): Promise<AccountState> {
  const session = await requireUser();
  if (formData.get("confirm") !== "DELETE") return { fieldErrors: { confirm: ["Type DELETE to confirm"] } };
  const r = await svc.deleteAccount(await makePorts(), { userId: session.userId, password: String(formData.get("password") ?? "") });
  if (!r.ok) return { fieldErrors: { password: [r.error] } };
  await destroySession();
  redirect("/?deleted=1");
}

/** Anything the admin does gets a line in the activity log. */
export async function logAdminAction(action: string, target?: string, detail?: string) {
  const session = await getSession();
  if (!session) return;
  const u = await prisma.user.findUnique({ where: { id: session.userId }, select: { name: true } });
  await audit({ actorId: session.userId, actorName: u?.name, action, target, detail });
}
