import { NextRequest } from "next/server";
import { prisma } from "@/lib/db";
import { getSession } from "@/lib/session";
import { subscribe } from "@/lib/redis";
import { channelFor, checkAccess, type LogEvent } from "@/lib/transcripts";

export const runtime = "nodejs";

/**
 * Server-Sent Events feed of new transcript lines.
 *
 * Live lines arrive through Redis pub/sub, so any number of app servers can serve any viewer.
 * To avoid gaps we subscribe first, then replay what the database already has after `?after=<seq>`,
 * then release any live lines buffered meanwhile (de-duplicated by `seq`).
 */
export async function GET(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const session = await getSession();
  if (!session) return new Response("Unauthorized", { status: 401 });

  const { id } = await params;
  const access = await checkAccess(id, session);
  if (!access.ok) return new Response(access.error, { status: access.status });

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
        try { controller.close(); } catch { /* already closed */ }
      };
      req.signal.addEventListener("abort", cleanup);

      try {
        unsubscribe = await subscribe(channelFor(id), (raw) => {
          const msg = JSON.parse(raw) as LogEvent | { type: "ended" };
          if ("type" in msg && msg.type === "ended") {
            if (replaying) ended = true;
            else emitEnded();
            return;
          }
          if (replaying) buffered.push(msg as LogEvent);
          else emit(msg as LogEvent);
        });
        const missed = await prisma.transcriptLog.findMany({
          where: { sessionId: id, seq: { gt: cursor } },
          orderBy: { seq: "asc" },
          select: { id: true, seq: true, text: true, source: true, speaker: true },
        });
        missed.forEach(emit);
        replaying = false;
        buffered.sort((a, b) => a.seq - b.seq).forEach(emit);
        if (ended) { emitEnded(); return; }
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
