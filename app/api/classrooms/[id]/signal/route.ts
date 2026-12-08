import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getSession } from "@/lib/session";
import { publisher } from "@/lib/redis";
import { setCameraLive } from "@/lib/classroomState";
import { channelFor, checkAccess } from "@/lib/transcripts";

const signalSchema = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("host-status"), active: z.boolean() }),
  z.object({ kind: z.literal("join"), viewerId: z.string().min(1).max(80) }),
  z.object({ kind: z.literal("need-fallback"), viewerId: z.string().min(1).max(80) }),
  z.object({ kind: z.literal("offer"), viewerId: z.string().min(1).max(80), sdp: z.object({ type: z.string(), sdp: z.string().max(40_000) }) }),
  z.object({ kind: z.literal("answer"), viewerId: z.string().min(1).max(80), sdp: z.object({ type: z.string(), sdp: z.string().max(40_000) }) }),
  z.object({
    kind: z.literal("ice"),
    viewerId: z.string().min(1).max(80),
    target: z.enum(["host", "viewer"]),
    candidate: z.record(z.string(), z.unknown()),
  }),
]);

/** POST /api/classrooms/[id]/signal — Lightweight WebRTC signaling relay for direct P2P teacher video. */
export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "Sign in required" }, { status: 401 });

  const { id } = await params;
  const access = await checkAccess(id, session);
  if (!access.ok) return NextResponse.json({ error: access.error }, { status: access.status });
  if (access.status !== "LIVE") return NextResponse.json({ error: "Session has ended" }, { status: 409 });

  const parsed = signalSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Invalid signal" }, { status: 400 });

  const isHost = access.hostId === session.userId;
  const msg = parsed.data;

  if (msg.kind === "host-status" || msg.kind === "offer" || (msg.kind === "ice" && msg.target === "viewer")) {
    if (!isHost) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }
  if (msg.kind === "host-status") setCameraLive(id, msg.active);

  try {
    await publisher().publish(channelFor(id), JSON.stringify({ type: "signal", ...msg }));
  } catch (e) {
    console.error("[signal] publish failed", e);
  }
  return NextResponse.json({ ok: true });
}
