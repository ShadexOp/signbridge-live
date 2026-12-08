import "server-only";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { publisher } from "@/lib/redis";
import { isId } from "@/lib/ids";
import type { Session } from "@/lib/session";

/** Typed questions: at most one every 2 seconds per person, so nobody can flood the live feed. */
const lastChat = ((globalThis as unknown as { __chat?: Map<string, number> }).__chat ??= new Map<string, number>());
export function allowChat(userId: string, now = Date.now()): boolean {
  const prev = lastChat.get(userId) ?? 0;
  if (now - prev < 2000) return false;
  lastChat.set(userId, now);
  if (lastChat.size > 5000) lastChat.clear(); // bound memory
  return true;
}

export const channelFor = (sessionId: string) => `classroom:${sessionId}:logs`;

export const segmentSchema = z.object({
  text: z.string().trim().min(1).max(2000),
  source: z.enum(["SPEECH", "SIGN", "CHAT"]).default("SPEECH"), // CHAT = a typed question from a participant
  lang: z.string().max(16).default("en-US"),
  confidence: z.number().min(0).max(1).nullish(),
});
export type SegmentInput = z.input<typeof segmentSchema>;

export interface LogEvent {
  id: string;
  seq: number;
  text: string;
  source: string;
  speaker: string | null;
  authorId: string | null;
  deleted?: boolean;
  deletedByName?: string | null;
  deletedByRole?: string | null;
}

export interface RawLogRow {
  id: string;
  seq: number;
  text: string;
  source: string;
  speaker: string | null;
  authorId: string | null;
  deletedAt?: Date | null;
  deletedByName?: string | null;
  deletedByRole?: string | null;
}

/** Masks deleted message content for students while preserving moderation visibility for the host/admin. */
export function sanitizeLogForViewer(row: RawLogRow, canSeeDeletedOriginal: boolean): LogEvent {
  const deleted = !!row.deletedAt;
  return {
    id: row.id,
    seq: row.seq,
    text: deleted && !canSeeDeletedOriginal ? "" : row.text,
    source: row.source,
    speaker: row.speaker,
    authorId: row.authorId ?? null,
    ...(deleted ? { deleted: true, deletedByName: row.deletedByName ?? null, deletedByRole: row.deletedByRole ?? null } : {}),
  };
}

type Access = { ok: true; hostId: string; status: string; title: string } | { ok: false; status: number; error: string };

/** Who may see a session: its host, or a student who joined with the code. */
export async function checkAccess(sessionId: string, session: Session): Promise<Access> {
  if (!isId(sessionId)) return { ok: false, status: 404, error: "Session not found" };
  const room = await prisma.classroomSession.findUnique({
    where: { id: sessionId },
    select: { hostId: true, status: true, title: true, enrollments: { where: { userId: session.userId }, select: { userId: true } } },
  });
  if (!room) return { ok: false, status: 404, error: "Session not found" };
  const allowed = session.role === "ADMIN" || room.hostId === session.userId || room.enrollments.length > 0;
  if (!allowed) return { ok: false, status: 403, error: "Join this classroom with its code first" };
  return { ok: true, hostId: room.hostId, status: room.status, title: room.title };
}

/**
 * Persist segments and fan them out over Redis.
 * The database is the source of truth; if Redis is down the lines are still saved,
 * and viewers catch up from the database when they reconnect.
 */
export async function appendSegments(sessionId: string, speaker: string, segments: z.output<typeof segmentSchema>[], authorId?: string | null): Promise<LogEvent[]> {
  // Two writers can pick the same next `seq` at once. The unique index (sessionId, seq) rejects the
  // loser, which simply retries with a fresh number. MongoDB transactions need a replica set (Atlas is one).
  let created: LogEvent[] | null = null;
  for (let attempt = 0; attempt < 4 && !created; attempt++) {
    try {
      created = await prisma.$transaction(async (tx) => {
        const { _max } = await tx.transcriptLog.aggregate({ where: { sessionId }, _max: { seq: true } });
        let seq = _max.seq ?? 0;
        const out: LogEvent[] = [];
        for (const s of segments) {
          const row = await tx.transcriptLog.create({
            data: { sessionId, seq: ++seq, text: s.text, source: s.source, speaker, authorId: authorId ?? null, lang: s.lang, confidence: s.confidence ?? null },
            select: { id: true, seq: true, text: true, source: true, speaker: true, authorId: true },
          });
          out.push(row);
        }
        return out;
      });
    } catch (e) {
      const code = (e as { code?: string }).code;
      if (attempt === 3 || (code !== "P2002" && code !== "P2034")) throw e; // only retry collisions / write conflicts
    }
  }
  if (!created) throw new Error("Could not save captions");

  try {
    const pub = publisher();
    await Promise.all(created.map((log) => pub.publish(channelFor(sessionId), JSON.stringify(log))));
  } catch (e) {
    console.error("[transcripts] Redis publish failed; viewers will catch up from the database", e);
  }
  return created;
}
