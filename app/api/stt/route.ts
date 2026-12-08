import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { getSession } from "@/lib/session";
import { toWhisperLang } from "@/lib/languages";
import { appendSegments, checkAccess } from "@/lib/transcripts";

/**
 * POST /api/stt   multipart: audio (WAV), sessionId, lang (BCP-47)
 * Host only. Sends one finished utterance to the Whisper service, saves the text as a caption line
 * and publishes it to viewers. Keeping the Whisper URL and key on the server means they never reach the browser.
 */
const MAX_BYTES = 6 * 1024 * 1024;

export async function POST(req: NextRequest) {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "Sign in required" }, { status: 401 });
  if (!process.env.WHISPER_URL) return NextResponse.json({ error: "Whisper is not configured on this server" }, { status: 501 });

  const form = await req.formData().catch(() => null);
  const audio = form?.get("audio");
  const sessionId = String(form?.get("sessionId") ?? "");
  const lang = String(form?.get("lang") ?? "en-US");
  if (!(audio instanceof File) || !sessionId) return NextResponse.json({ error: "audio and sessionId are required" }, { status: 400 });
  if (audio.size > MAX_BYTES) return NextResponse.json({ error: "Audio chunk too large" }, { status: 413 });

  const access = await checkAccess(sessionId, session);
  if (!access.ok) return NextResponse.json({ error: access.error }, { status: access.status });
  if (session.role === "ADMIN" && access.hostId !== session.userId) return NextResponse.json({ error: "Administrators cannot broadcast speech" }, { status: 403 });
  if (access.status !== "LIVE") return NextResponse.json({ error: "Session has ended" }, { status: 409 });

  const upstream = new FormData();
  upstream.set("audio", audio, "utterance.wav");
  upstream.set("language", toWhisperLang(lang));

  let text = "";
  try {
    const res = await fetch(`${process.env.WHISPER_URL}/transcribe`, {
      method: "POST",
      headers: process.env.WHISPER_API_KEY ? { "x-api-key": process.env.WHISPER_API_KEY } : {},
      body: upstream,
      signal: AbortSignal.timeout(30_000),
    });
    if (!res.ok) throw new Error(`Whisper responded ${res.status}`);
    text = String((await res.json()).text ?? "").trim();
  } catch (e) {
    console.error("[stt]", e);
    return NextResponse.json({ error: "The speech service is unavailable" }, { status: 502 });
  }

  if (!text) return NextResponse.json({ text: "", saved: 0 });

  const user = await prisma.user.findUnique({ where: { id: session.userId }, select: { name: true } });
  const [log] = await appendSegments(sessionId, user?.name ?? "Unknown", [{ text, source: "SPEECH", lang, confidence: null }], session.userId);
  return NextResponse.json({ text, saved: 1, seq: log.seq });
}
