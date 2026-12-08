import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getSessionPayload } from "@/lib/session";
import { isId } from "@/lib/ids";
import { publisher } from "@/lib/redis";
import { cacheLiveHost, getCachedLiveHost, setCameraFrame, setCameraLive } from "@/lib/classroomState";
import { channelFor, checkAccess } from "@/lib/transcripts";

const schema = z.object({
  active: z.boolean(),
  frame: z.string().max(180_000).optional(),
});

/** POST /api/classrooms/[id]/camera — Fast zero-DB-per-frame fallback relay when WebRTC P2P is blocked. */
export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const session = await getSessionPayload();
  if (!session) return NextResponse.json({ error: "Sign in required" }, { status: 401 });

  const { id } = await params;
  if (!isId(id)) return NextResponse.json({ error: "Session not found" }, { status: 404 });

  if (!getCachedLiveHost(id, session.userId)) {
    const access = await checkAccess(id, session);
    if (!access.ok) return NextResponse.json({ error: access.error }, { status: access.status });
    if (access.hostId !== session.userId) return NextResponse.json({ error: "Only the session host can broadcast camera" }, { status: 403 });
    if (access.status !== "LIVE") return NextResponse.json({ error: "Session has ended" }, { status: 409 });
    cacheLiveHost(id, session.userId);
  }

  const parsed = schema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Invalid frame payload" }, { status: 400 });

  const { active, frame } = parsed.data;
  if (active && (!frame || !/^data:image\/(jpeg|webp);base64,[A-Za-z0-9+/=]+$/.test(frame))) {
    return NextResponse.json({ error: "Invalid image frame" }, { status: 400 });
  }

  setCameraFrame(id, active, frame);
  if (!active) setCameraLive(id, false);
  try {
    await publisher().publish(channelFor(id), JSON.stringify({ type: "camera", active, ...(active ? { frame } : {}) }));
  } catch (e) {
    console.error("[camera] publish failed", e);
  }
  return NextResponse.json({ ok: true });
}
