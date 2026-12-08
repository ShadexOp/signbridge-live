import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getSession } from "@/lib/session";
import { publisher } from "@/lib/redis";
import { setCameraFrame } from "@/lib/classroomState";
import { channelFor, checkAccess } from "@/lib/transcripts";

const schema = z.object({
  active: z.boolean(),
  frame: z.string().max(220_000).optional(),
});

/** POST /api/classrooms/[id]/camera — Host relays live webcam frames to students over SSE. */
export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "Sign in required" }, { status: 401 });

  const { id } = await params;
  const access = await checkAccess(id, session);
  if (!access.ok) return NextResponse.json({ error: access.error }, { status: access.status });
  if (access.hostId !== session.userId) return NextResponse.json({ error: "Only the session host can broadcast camera" }, { status: 403 });
  if (access.status !== "LIVE") return NextResponse.json({ error: "Session has ended" }, { status: 409 });

  const parsed = schema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Invalid frame payload" }, { status: 400 });

  const { active, frame } = parsed.data;
  if (active && (!frame || !/^data:image\/(jpeg|webp);base64,[A-Za-z0-9+/=]+$/.test(frame))) {
    return NextResponse.json({ error: "Invalid image frame" }, { status: 400 });
  }

  setCameraFrame(id, active, frame);
  try {
    await publisher().publish(channelFor(id), JSON.stringify({ type: "camera", active, ...(active ? { frame } : {}) }));
  } catch (e) {
    console.error("[camera] publish failed", e);
  }
  return NextResponse.json({ ok: true });
}
