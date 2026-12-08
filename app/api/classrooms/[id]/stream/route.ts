import { NextRequest } from "next/server";
import { prisma } from "@/lib/db";
import { getSession } from "@/lib/session";
import { publisher, subscribe } from "@/lib/redis";
import { addViewer, getCameraState, isCameraLive, removeViewer } from "@/lib/classroomState";
import { channelFor, checkAccess, sanitizeLogForViewer, type LogEvent } from "@/lib/transcripts";

export const runtime = "nodejs";

type StreamMsg =
  | LogEvent
  | { type: "ended" }
  | { type: "camera"; active: boolean; frame?: string }
  | { type: "presence"; onlineUserIds: string[]; raisedUserIds: string[] }
  | { type: "participants"; participants: { id: string; name: string; joinedAt: string }[] }
  | { type: "removed"; userId: string }
  | { type: "deleted"; id: string; deletedByName: string; deletedByRole: string; authorId: string | null }
  | { type: "signal"; kind: string; viewerId?: string; target?: "host" | "viewer"; active?: boolean; sdp?: unknown; candidate?: unknown };

/**
 * Server-Sent Events feed of new transcript lines, camera frames, presence, and moderation events.
 */
export async function GET(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const session = await getSession();
  if (!session) return new Response("Unauthorized", { status: 401 });

  const { id } = await params;
  const access = await checkAccess(id, session);
  if (!access.ok) return new Response(access.error, { status: access.status });

  const canSeeDeletedOriginal = access.hostId === session.userId || session.role === "ADMIN";
  let cursor = Number(req.nextUrl.searchParams.get("after") ?? 0) || 0;
  const encoder = new TextEncoder();
  let cleanup = () => {};

  const stream = new ReadableStream({
    async start(controller) {
      let closed = false;
      const send = (chunk: string) => { if (!closed) controller.enqueue(encoder.encode(chunk)); };
      const emit = (log: LogEvent) => {
        if (log.seq <= cursor) return;
        cursor = log.seq;
        send(`event: log\ndata: ${JSON.stringify(log)}\n\n`);
      };

      let replaying = true;
      let ended = access.status === "ENDED";
      const buffered: LogEvent[] = [];
      const emitEnded = () => {
        send("event: ended\ndata: {}\n\n");
        cleanup();
      };
      const heartbeat = setInterval(async () => {
        send(": keep-alive\n\n");
        // Fallback check so ended sessions still close even without Redis across separate server workers.
        const room = await prisma.classroomSession.findUnique({ where: { id }, select: { status: true } }).catch(() => null);
        if (room && room.status === "ENDED") emitEnded();
      }, 20_000); // keeps proxies from closing idle streams
      let unsubscribe = () => {};

      cleanup = () => {
        if (closed) return;
        closed = true;
        clearInterval(heartbeat);
        unsubscribe();
        const presenceAfter = removeViewer(id, session.userId);
        void publisher().publish(channelFor(id), JSON.stringify({ type: "presence", ...presenceAfter })).catch(() => {});
        try { controller.close(); } catch { /* already closed */ }
      };
      req.signal.addEventListener("abort", cleanup);

      try {
        unsubscribe = await subscribe(channelFor(id), (raw) => {
          const msg = JSON.parse(raw) as StreamMsg;
          if ("type" in msg) {
            if (msg.type === "ended") {
              if (replaying) ended = true;
              else emitEnded();
              return;
            }
            if (msg.type === "removed") {
              if (msg.userId === session.userId) {
                send("event: removed\ndata: {}\n\n");
                cleanup();
              }
              return;
            }
            if (msg.type === "deleted") {
              send(`event: deleted\ndata: ${JSON.stringify({ id: msg.id, deletedByName: msg.deletedByName, deletedByRole: msg.deletedByRole, keepText: canSeeDeletedOriginal })}\n\n`);
              return;
            }
            if (msg.type === "camera") {
              send(`event: camera\ndata: ${JSON.stringify({ active: msg.active, ...(msg.frame ? { frame: msg.frame } : {}) })}\n\n`);
              return;
            }
            if (msg.type === "presence") {
              send(`event: presence\ndata: ${JSON.stringify({ onlineUserIds: msg.onlineUserIds, raisedUserIds: msg.raisedUserIds })}\n\n`);
              return;
            }
            if (msg.type === "participants") {
              send(`event: participants\ndata: ${JSON.stringify({ participants: msg.participants })}\n\n`);
              return;
            }
            if (msg.type === "signal") {
              const isHostViewer = access.hostId === session.userId;
              const forHost = msg.kind === "join" || msg.kind === "need-fallback" || msg.kind === "answer" || (msg.kind === "ice" && msg.target === "host");
              const forViewer = msg.kind === "host-status" || msg.kind === "offer" || (msg.kind === "ice" && msg.target === "viewer");
              if ((forHost && isHostViewer) || (forViewer && !isHostViewer)) {
                send(`event: signal\ndata: ${JSON.stringify({ kind: msg.kind, viewerId: msg.viewerId, target: msg.target, active: msg.active, sdp: msg.sdp, candidate: msg.candidate })}\n\n`);
              }
              return;
            }
          }
          if (replaying) buffered.push(msg as LogEvent);
          else emit(msg as LogEvent);
        });

        const missed = await prisma.transcriptLog.findMany({
          where: { sessionId: id, seq: { gt: cursor } },
          orderBy: { seq: "asc" },
          select: { id: true, seq: true, text: true, source: true, speaker: true, authorId: true, deletedAt: true, deletedByName: true, deletedByRole: true },
        });
        missed.map((r) => sanitizeLogForViewer(r, canSeeDeletedOriginal)).forEach(emit);
        replaying = false;
        buffered.sort((a, b) => a.seq - b.seq).forEach(emit);
        if (ended) { emitEnded(); return; }

        const presence = addViewer(id, session.userId);
        send(`event: presence\ndata: ${JSON.stringify(presence)}\n\n`);
        void publisher().publish(channelFor(id), JSON.stringify({ type: "presence", ...presence })).catch(() => {});

        const cam = getCameraState(id);
        if (cam.active && cam.frame) {
          send(`event: camera\ndata: ${JSON.stringify(cam)}\n\n`);
        }
        if (access.hostId !== session.userId && isCameraLive(id)) {
          send(`event: signal\ndata: ${JSON.stringify({ kind: "host-status", active: true })}\n\n`);
        }
        send(": connected\n\n");
      } catch (e) {
        console.error("[sse]", e);
        send("event: fatal\ndata: {}\n\n"); // client falls back to reconnecting
        cleanup();
      }
    },
    cancel() { cleanup(); },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "text/event-stream",
      "Cache-Control": "no-cache, no-transform",
      Connection: "keep-alive",
      "X-Accel-Buffering": "no", // disable nginx buffering
    },
  });
}
