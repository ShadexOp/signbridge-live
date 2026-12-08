import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getSession } from "@/lib/session";
import { isId } from "@/lib/ids";
import { publisher } from "@/lib/redis";
import { clearAllHands, getPresence, setHand } from "@/lib/classroomState";
import { channelFor, checkAccess } from "@/lib/transcripts";

const schema = z.object({
  raised: z.boolean().optional(),
  targetUserId: z.string().optional(),
  clearAll: z.boolean().optional(),
});

/** POST /api/classrooms/[id]/hand — Raise/lower hand (students) or lower/clear hands (host). */
export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "Sign in required" }, { status: 401 });

  const { id } = await params;
  const access = await checkAccess(id, session);
  if (!access.ok) return NextResponse.json({ error: access.error }, { status: access.status });
  if (access.status !== "LIVE") return NextResponse.json({ error: "Session has ended" }, { status: 409 });

  const parsed = schema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Invalid request" }, { status: 400 });

  const isHost = access.hostId === session.userId;
  const { raised, targetUserId, clearAll } = parsed.data;
  let snapshot = getPresence(id);

  if (clearAll && isHost) {
    snapshot = clearAllHands(id);
  } else if (targetUserId && isHost && isId(targetUserId)) {
    snapshot = setHand(id, targetUserId, !!raised);
  } else if (!isHost && session.role !== "ADMIN") {
    snapshot = setHand(id, session.userId, !!raised);
  } else {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  try {
    await publisher().publish(channelFor(id), JSON.stringify({ type: "presence", ...snapshot }));
  } catch (e) {
    console.error("[hand] publish failed", e);
  }
  return NextResponse.json({ ok: true, ...snapshot });
}
