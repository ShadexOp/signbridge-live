"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { getSession } from "@/lib/session";
import { isId } from "@/lib/ids";
import { audit } from "@/lib/audit";
import { publisher } from "@/lib/redis";
import { clearLiveRoomCache } from "@/lib/classroomState";
import { channelFor } from "@/lib/transcripts";

/**
 * Every admin action re-checks the role in the database, not just in the login cookie,
 * so a demoted admin loses access immediately instead of when their cookie expires.
 */
async function requireAdmin() {
  const session = await getSession();
  if (!session) redirect("/login");
  const user = await prisma.user.findUnique({ where: { id: session.userId }, select: { id: true, role: true } });
  if (!user || user.role !== "ADMIN") redirect("/dashboard");
  return user;
}

const record = async (adminId: string, action: string, target: string, detail?: string) => {
  const a = await prisma.user.findUnique({ where: { id: adminId }, select: { name: true } });
  await audit({ actorId: adminId, actorName: a?.name, action, target, detail });
};

const idSchema = z.string().refine(isId, "Invalid id");

export async function setUserRole(formData: FormData) {
  const admin = await requireAdmin();
  const userId = idSchema.parse(formData.get("userId"));
  const role = z.enum(["STUDENT", "TEACHER", "ADMIN"]).parse(formData.get("role"));
  if (userId === admin.id) return; // admins can't change their own role, so there is always at least one admin
  const before = await prisma.user.findUnique({ where: { id: userId }, select: { email: true, role: true } });
  // Changing the role also bumps sessionVersion, so the person's open sessions are re-checked straight away.
  await prisma.user.update({ where: { id: userId }, data: { role, sessionVersion: { increment: 1 } } });
  await record(admin.id, "admin.role_change", before?.email ?? userId, `${before?.role} -> ${role}`);
  revalidatePath("/admin");
}

export async function deleteUser(formData: FormData) {
  const admin = await requireAdmin();
  const userId = idSchema.parse(formData.get("userId"));
  if (userId === admin.id) return;
  const gone = await prisma.user.findUnique({ where: { id: userId }, select: { email: true } });
  await prisma.user.delete({ where: { id: userId } }); // cascades to their sessions, flags and notes
  await record(admin.id, "admin.user_deleted", gone?.email ?? userId);
  revalidatePath("/admin");
}

export async function endSessionAsAdmin(formData: FormData) {
  const admin = await requireAdmin();
  const id = idSchema.parse(formData.get("sessionId"));
  const { count } = await prisma.classroomSession.updateMany({ where: { id, status: { in: ["LIVE", "SCHEDULED"] } }, data: { status: "ENDED", endedAt: new Date() } });
  if (count) {
    clearLiveRoomCache(id);
    try { await publisher().publish(channelFor(id), JSON.stringify({ type: "ended" })); }
    catch (e) { console.error("[admin] publish ended failed", e); }
    revalidatePath(`/classroom/${id}`);
    revalidatePath(`/lectures/${id}`);
  }
  await record(admin.id, "admin.session_ended", id);
  revalidatePath("/admin");
}

export async function deleteSession(formData: FormData) {
  const admin = await requireAdmin();
  const id = idSchema.parse(formData.get("sessionId"));
  await prisma.classroomSession.delete({ where: { id } }).catch(() => {}); // already gone is fine
  await record(admin.id, "admin.session_deleted", id);
  revalidatePath("/admin");
}
