import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { getSession } from "@/lib/session";
import { isId } from "@/lib/ids";
import { allowChat, appendSegments, checkAccess, sanitizeLogForViewer, segmentSchema } from "@/lib/transcripts";

/**
 * GET    /api/transcripts?sessionId=…&format=json|txt|srt&after=<seq>   (host or enrolled student)
 * POST   /api/transcripts   { sessionId, segments: [...] }
 *          SPEECH lines: host only.   SIGN lines: any participant (a signing student or interpreter).
 * DELETE /api/transcripts?sessionId=…   (host only; removes all lines for the session)
 */

const postSchema = z.object({
  sessionId: z.string().min(1),
  segments: z.array(segmentSchema).min(1).max(50),
});

const fail = (status: number, error: string) => NextResponse.json({ error }, { status });

export async function GET(req: NextRequest) {
  const session = await getSession();
  if (!session) return fail(401, "Sign in required");

  const params = req.nextUrl.searchParams;
  const sessionId = params.get("sessionId");
  if (!sessionId) return fail(400, "sessionId is required");
  const format = params.get("format") ?? "json";
  const after = Number(params.get("after") ?? 0) || 0;

  const access = await checkAccess(sessionId, session);
  if (!access.ok) return fail(access.status, access.error);

  const canSeeDeletedOriginal = access.hostId === session.userId || session.role === "ADMIN";
  const [room, rawLogs] = await Promise.all([
    prisma.classroomSession.findUniqueOrThrow({ where: { id: sessionId }, select: { startedAt: true } }),
    prisma.transcriptLog.findMany({
      where: { sessionId, seq: { gt: after } },
      orderBy: { seq: "asc" },
      select: { id: true, seq: true, text: true, source: true, speaker: true, authorId: true, deletedAt: true, deletedByName: true, deletedByRole: true, createdAt: true },
    }),
  ]);
  const logs = rawLogs.map((l) => ({ ...sanitizeLogForViewer(l, canSeeDeletedOriginal), createdAt: l.createdAt }));
  const filename = access.title.replace(/[^\w-]+/g, "_") || "transcript";

  if (format === "txt") {
    const body = logs.map((l) => {
      if (l.deleted) {
        const note = `deleted by ${l.deletedByName ?? "user"}`;
        return canSeeDeletedOriginal && l.text ? `[${note}: ${l.text}]` : `[${note}]`;
      }
      return l.source === "SIGN" ? `[sign${l.speaker ? `: ${l.speaker}` : ""}] ${l.text}` : l.source === "CHAT" ? `[question${l.speaker ? `: ${l.speaker}` : ""}] ${l.text}` : l.text;
    }).join("\n");
    return new NextResponse(body, {
      headers: {
        "Content-Type": "text/plain; charset=utf-8",
        "Content-Disposition": `attachment; filename="${filename}.txt"`,
      },
    });
  }

  if (format === "srt") {
    // Times are relative to the session start; each line is shown for 3 seconds.
    const t0 = room.startedAt.getTime();
    const stamp = (ms: number) => {
      const d = new Date(Math.max(0, ms));
      const p = (n: number, w = 2) => String(n).padStart(w, "0");
      return `${p(d.getUTCHours())}:${p(d.getUTCMinutes())}:${p(d.getUTCSeconds())},${p(d.getUTCMilliseconds(), 3)}`;
    };
    const body = logs
      .filter((l) => !l.deleted)
      .map((l, i) => {
        const start = l.createdAt.getTime() - t0;
        return `${i + 1}\n${stamp(start)} --> ${stamp(start + 3000)}\n${l.text}\n`;
      })
      .join("\n");
    return new NextResponse(body, {
      headers: {
        "Content-Type": "application/x-subrip; charset=utf-8",
        "Content-Disposition": `attachment; filename="${filename}.srt"`,
      },
    });
  }

  return NextResponse.json({ logs });
}

export async function POST(req: NextRequest) {
  const session = await getSession();
  if (!session) return fail(401, "Sign in required");

  const parsed = postSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Invalid request", details: parsed.error.flatten() }, { status: 400 });
  const { sessionId, segments } = parsed.data;

  const access = await checkAccess(sessionId, session);
  if (!access.ok) return fail(access.status, access.error);
  if (access.status !== "LIVE") return fail(409, "Session has ended");

  const isHost = access.hostId === session.userId;
  if (session.role === "ADMIN" && !isHost) return fail(403, "Administrators cannot post to live classrooms");

  if (segments.some((s) => s.source === "CHAT")) {
    if (segments.some((s) => s.source === "CHAT" && s.text.length > 300)) return fail(400, "Messages are limited to 300 characters");
    if (!isHost && !allowChat(session.userId)) return fail(429, "Please wait a moment before sending another message");
  }

  const user = await prisma.user.findUnique({ where: { id: session.userId }, select: { name: true } });
  const created = await appendSegments(sessionId, user?.name ?? "Unknown", segments, session.userId);
  return NextResponse.json({ saved: created.length, logs: created }, { status: 201 });
}

export async function DELETE(req: NextRequest) {
  const session = await getSession();
  if (!session) return fail(401, "Sign in required");
  if (session.role !== "TEACHER") return fail(403, "Only teachers can delete transcripts");

  const sessionId = req.nextUrl.searchParams.get("sessionId");
  if (!isId(sessionId)) return fail(400, "A valid sessionId is required");

  // Ownership is part of the WHERE clause, so a teacher can't delete someone else's transcript.
  const { count } = await prisma.transcriptLog.deleteMany({ where: { sessionId, session: { hostId: session.userId } } });
  return NextResponse.json({ deleted: count });
}
