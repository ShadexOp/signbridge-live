import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getSession } from "@/lib/session";
import { LIMITS, rateLimit } from "@/lib/rateLimit";

export const runtime = "nodejs";

/**
 * Translates one caption line through a LibreTranslate server (free, open source, self-hosted; see README).
 * Disabled unless TRANSLATE_URL is set. Your captions go only to that server.
 */
const body = z.object({ text: z.string().trim().min(1).max(600), target: z.enum(["en", "hi", "pa", "es", "fr", "de"]), source: z.string().max(5).optional() });
const cache = ((globalThis as unknown as { __tr?: Map<string, string> }).__tr ??= new Map<string, string>());

export async function POST(req: NextRequest) {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "Sign in required" }, { status: 401 });
  const base = process.env.TRANSLATE_URL;
  if (!base) return NextResponse.json({ error: "Translation isn't set up on this server" }, { status: 501 });

  const rl = rateLimit(`translate:${session.userId}`, LIMITS.translate);
  if (!rl.ok) return NextResponse.json({ error: "Too many translation requests" }, { status: 429 });

  const parsed = body.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Invalid request" }, { status: 400 });
  const { text, target, source } = parsed.data;

  const key = `${source ?? "auto"}|${target}|${text}`;
  const hit = cache.get(key);
  if (hit) return NextResponse.json({ translated: hit });

  try {
    const res = await fetch(`${base.replace(/\/+$/, "")}/translate`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ q: text, source: source ?? "auto", target, format: "text", ...(process.env.TRANSLATE_API_KEY ? { api_key: process.env.TRANSLATE_API_KEY } : {}) }),
      signal: AbortSignal.timeout(10_000),
    });
    if (!res.ok) throw new Error(`translator responded ${res.status}`);
    const translated = String((await res.json()).translatedText ?? "").trim();
    if (!translated) throw new Error("empty translation");
    if (cache.size > 2000) cache.clear();
    cache.set(key, translated);
    return NextResponse.json({ translated });
  } catch (e) {
    console.error("[translate]", e instanceof Error ? e.message : e);
    return NextResponse.json({ error: "The translation service is unavailable" }, { status: 502 });
  }
}
