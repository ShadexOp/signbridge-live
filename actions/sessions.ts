"use server";

import { randomInt } from "node:crypto";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { getSession } from "@/lib/session";
import { isId } from "@/lib/ids";
import { sendEmail } from "@/lib/email";
import { transcriptEmail } from "@/lib/emailTemplates";
import { publisher } from "@/lib/redis";
import { clearLiveRoomCache } from "@/lib/classroomState";
import { channelFor, checkAccess } from "@/lib/transcripts";
import { LIMITS, rateLimit, waitMessage } from "@/lib/rateLimit";
import { summarize } from "@/lib/summarize";
import { appUrl } from "@/lib/ip";


export interface FormState { error?: string }

// No 0/O/1/I, so codes are easy to read aloud and type.
const ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
const makeCode = () => Array.from({ length: 6 }, () => ALPHABET[randomInt(ALPHABET.length)]).join("");

export async function createClassroom(_prev: FormState, formData: FormData): Promise<FormState> {
  const session = await getSession();
  if (!session) redirect("/login");
  if (session.role !== "TEACHER") return { error: "Only teachers can start a classroom" };

  const title = z.string().trim().min(3, "Give the lecture a title (3+ characters)").max(100).safeParse(formData.get("title"));
  if (!title.success) return { error: title.error.issues[0].message };

  // The browser converts the teacher's local date and time to an exact instant (ISO string) before sending it.
  let scheduledFor: Date | null = null;
  const rawWhen = String(formData.get("scheduledFor") ?? "");
  if (rawWhen) {
    const d = new Date(rawWhen);
    if (Number.isNaN(d.getTime())) return { error: "That date and time isn't valid." };
    if (d.getTime() > Date.now() + 2 * 60_000) {
      if (d.getTime() > Date.now() + 180 * 24 * 3600_000) return { error: "Schedule lectures within the next 6 months." };
      scheduledFor = d;
    }
  }

  let id: string | null = null;
  for (let attempt = 0; attempt < 5 && !id; attempt++) {
    try {
      const room = await prisma.classroomSession.create({
        data: { title: title.data, joinCode: makeCode(), hostId: session.userId, status: scheduledFor ? "SCHEDULED" : "LIVE", scheduledFor },
        select: { id: true },
      });
      id = room.id;
    } catch (e) {
      if ((e as { code?: string }).code !== "P2002") throw e; // retry only on join-code collision
    }
  }
  if (!id) return { error: "Couldn't create the classroom. Try again." };
  redirect(`/classroom/${id}`);
}

async function broadcastParticipants(sessionId: string) {
  try {
    const enrollments = await prisma.enrollment.findMany({
      where: { sessionId },
      orderBy: { joinedAt: "asc" },
      select: { joinedAt: true, user: { select: { id: true, name: true } } },
    });
    const participants = enrollments.map((e) => ({ id: e.user.id, name: e.user.name, joinedAt: e.joinedAt.toISOString() }));
    await publisher().publish(channelFor(sessionId), JSON.stringify({ type: "participants", participants }));
  } catch (e) {
    console.error("[sessions] publish participants failed", e);
  }
}

export async function joinClassroom(_prev: FormState, formData: FormData): Promise<FormState> {
  const session = await getSession();
  if (!session) redirect("/login");

  const code = String(formData.get("code") ?? "").trim().toUpperCase();
  if (code.length !== 6) return { error: "Join codes have 6 characters" };

  const room = await prisma.classroomSession.findUnique({ where: { joinCode: code }, select: { id: true, hostId: true } });
  if (!room) return { error: "No classroom has that code. Check it with your teacher." };

  if (room.hostId !== session.userId) {
    await prisma.enrollment.upsert({
      where: { userId_sessionId: { userId: session.userId, sessionId: room.id } },
      create: { userId: session.userId, sessionId: room.id },
      update: {},
    });
    await broadcastParticipants(room.id);
    revalidatePath(`/classroom/${room.id}`);
  }
  redirect(`/classroom/${room.id}`);
}

export async function endClassroom(formData: FormData) {
  const session = await getSession();
  if (!session) redirect("/login");
  const id = String(formData.get("sessionId") ?? "");
  if (!isId(id)) redirect("/dashboard");

  // Ownership in the WHERE clause: only the host can end their own session.
  const { count } = await prisma.classroomSession.updateMany({
    where: { id, hostId: session.userId, status: { in: ["LIVE", "SCHEDULED"] } },
    data: { status: "ENDED", endedAt: new Date() },
  });
  if (count) {
    clearLiveRoomCache(id);
    try { await publisher().publish(channelFor(id), JSON.stringify({ type: "ended" })); }
    catch (e) { console.error("[sessions] publish ended failed", e); }
    revalidatePath("/dashboard");
    revalidatePath(`/classroom/${id}`);
    revalidatePath(`/lectures/${id}`);
  }
  redirect(`/lectures/${id}`);
}


/* ---------------- running a class ---------------- */

async function ownRoom(sessionId: string) {
  const session = await getSession();
  if (!session || !isId(sessionId)) return null;
  const room = await prisma.classroomSession.findFirst({ where: { id: sessionId, hostId: session.userId }, select: { id: true, status: true, title: true } });
  return room ? { session, room } : null;
}

/** Turns a scheduled lecture live right now. */
export async function startClassroom(formData: FormData) {
  const own = await ownRoom(String(formData.get("sessionId") ?? ""));
  if (own?.room.status === "SCHEDULED") {
    await prisma.classroomSession.update({ where: { id: own.room.id }, data: { status: "LIVE", startedAt: new Date() } });
    revalidatePath(`/classroom/${own.room.id}`);
  }
  if (own) redirect(`/classroom/${own.room.id}`);
  redirect("/dashboard");
}

export async function renameClassroom(_prev: FormState, formData: FormData): Promise<FormState> {
  const own = await ownRoom(String(formData.get("sessionId") ?? ""));
  if (!own) return { error: "Only the host can do that." };
  const title = z.string().trim().min(3, "Use at least 3 characters").max(100).safeParse(formData.get("title"));
  if (!title.success) return { error: title.error.issues[0].message };
  await prisma.classroomSession.update({ where: { id: own.room.id }, data: { title: title.data } });
  revalidatePath(`/classroom/${own.room.id}`);
  return {};
}

/** A new join code. People already in the class stay in; anyone who only had the old code can't join. */
export async function regenerateJoinCode(formData: FormData) {
  const own = await ownRoom(String(formData.get("sessionId") ?? ""));
  if (!own) return;
  for (let attempt = 0; attempt < 5; attempt++) {
    try { await prisma.classroomSession.update({ where: { id: own.room.id }, data: { joinCode: makeCode() } }); break; }
    catch (e) { if ((e as { code?: string }).code !== "P2002") throw e; }
  }
  revalidatePath(`/classroom/${own.room.id}`);
}

export async function removeStudent(formData: FormData) {
  const own = await ownRoom(String(formData.get("sessionId") ?? ""));
  const userId = String(formData.get("userId") ?? "");
  if (!own || !isId(userId)) return;
  const { count } = await prisma.enrollment.deleteMany({ where: { sessionId: own.room.id, userId } });
  if (count) {
    try { await publisher().publish(channelFor(own.room.id), JSON.stringify({ type: "removed", userId })); }
    catch (e) { console.error("[sessions] publish removed failed", e); }
    await broadcastParticipants(own.room.id);
  }
  revalidatePath(`/classroom/${own.room.id}`);
}

/** A student leaves a class they joined. */
export async function leaveClassroom(formData: FormData) {
  const session = await getSession();
  const sessionId = String(formData.get("sessionId") ?? "");
  if (!session || !isId(sessionId)) redirect("/dashboard");
  const { count } = await prisma.enrollment.deleteMany({ where: { sessionId, userId: session.userId } });
  if (count) await broadcastParticipants(sessionId);
  revalidatePath("/dashboard");
  revalidatePath(`/classroom/${sessionId}`);
  redirect("/dashboard");
}

/* ---------------- email a transcript ---------------- */

/** Emails the signed-in person a copy of a lecture's transcript, with a summary and key terms. */
export async function emailTranscript(sessionId: string): Promise<{ ok: boolean; message: string }> {
  const session = await getSession();
  if (!session) return { ok: false, message: "Your session has expired. Sign in again." };
  const access = await checkAccess(sessionId, session);
  if (!access.ok) return { ok: false, message: access.error };

  const user = await prisma.user.findUnique({ where: { id: session.userId }, select: { email: true, name: true } });
  if (!user || !user.email.includes("@")) return { ok: false, message: "Your account has no email address to send to." };
  const rl = rateLimit(`transcript-mail:${session.userId}`, LIMITS.emailTranscript);
  if (!rl.ok) return { ok: false, message: waitMessage(rl) };

  const logs = await prisma.transcriptLog.findMany({ where: { sessionId }, orderBy: { seq: "asc" }, take: 5000, select: { text: true, source: true, speaker: true, deletedAt: true, deletedByName: true } });
  if (logs.length === 0) return { ok: false, message: "This lecture has no captions to send yet." };

  const canSeeDeletedOriginal = access.hostId === session.userId || session.role === "ADMIN";
  const label = (l: { text: string; source: string; speaker: string | null; deletedAt: Date | null; deletedByName: string | null }) => {
    if (l.deletedAt) {
      const note = `deleted by ${l.deletedByName ?? "user"}`;
      return canSeeDeletedOriginal ? `[${note}: ${l.text}]` : `[${note}]`;
    }
    return l.source === "SPEECH" ? l.text : `[${l.source === "SIGN" ? "sign" : "question"}${l.speaker ? `: ${l.speaker}` : ""}] ${l.text}`;
  };
  const { summary, keyTerms } = summarize(logs.filter((l) => !l.deletedAt && l.source === "SPEECH").map((l) => l.text));
  const r = await sendEmail({ to: { email: user.email, name: user.name }, ...transcriptEmail(user.name, access.title, summary, keyTerms, logs.map(label).join("\n"), `${await appUrl()}/lectures/${sessionId}`) });
  if (!r.ok) { console.error("[email]", r.error); return { ok: false, message: "We couldn't send the email just now. Try again in a moment." }; }
  return { ok: true, message: r.mode === "console" ? "No email provider is configured, so the message was printed in the server console." : `Sent to ${user.email}.` };
}
