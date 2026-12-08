import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { getSession } from "@/lib/session";
import { isId } from "@/lib/ids";
import { publisher } from "@/lib/redis";
import { channelFor, checkAccess } from "@/lib/transcripts";

/**
 * DELETE /api/transcripts/[logId]
 * Soft-deletes a chat/sign/speech line:
 *  - Students can delete only their own messages.
 *  - The session host (teacher) and admins can delete any message.
 *  - Students only see "(deleted by ...)" without the original text; the host retains visibility of the original text.
 */
export async function DELETE(_req: NextRequest, { params }: { params: Promise<{ logId: string }> }) {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "Sign in required" }, { status: 401 });

  const { logId } = await params;
  if (!isId(logId)) return NextResponse.json({ error: "Invalid message id" }, { status: 400 });

  const log = await prisma.transcriptLog.findUnique({
    where: { id: logId },
    select: { id: true, sessionId: true, authorId: true, deletedAt: true },
  });
  if (!log) return NextResponse.json({ error: "Message not found" }, { status: 404 });

  const access = await checkAccess(log.sessionId, session);
  if (!access.ok) return NextResponse.json({ error: access.error }, { status: access.status });

  const isHost = access.hostId === session.userId;
  const isOwner = !!log.authorId && log.authorId === session.userId;
  if (!isHost && session.role !== "ADMIN" && !isOwner) {
    return NextResponse.json({ error: "You can only delete your own messages" }, { status: 403 });
  }

  if (log.deletedAt) return NextResponse.json({ ok: true, alreadyDeleted: true });

  const actor = await prisma.user.findUnique({ where: { id: session.userId }, select: { name: true } });
  const deletedByName = actor?.name ?? (isHost ? "Teacher" : "Student");
  const deletedByRole = isHost ? "TEACHER" : session.role;

  await prisma.transcriptLog.update({
    where: { id: logId },
    data: {
      deletedAt: new Date(),
      deletedById: session.userId,
      deletedByName,
      deletedByRole,
    },
  });

  try {
    await publisher().publish(
      channelFor(log.sessionId),
      JSON.stringify({ type: "deleted", id: logId, deletedByName, deletedByRole, authorId: log.authorId }),
    );
  } catch (e) {
    console.error("[transcripts] delete publish failed", e);
  }

  return NextResponse.json({ ok: true, id: logId, deletedByName, deletedByRole });
}
