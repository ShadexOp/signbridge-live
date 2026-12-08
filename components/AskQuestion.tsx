"use client";

import { Send } from "lucide-react";
import { useState } from "react";
import { primaryBtn } from "@/components/ui";

/** Lets both students and the teacher converse in the shared classroom feed by typing. */
export default function AskQuestion({ sessionId, enabled, isHost = false }: { sessionId: string; enabled: boolean; isHost?: boolean }) {
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    const q = text.trim();
    if (!q) return;
    setBusy(true);
    try {
      const res = await fetch("/api/transcripts", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ sessionId, segments: [{ text: q, source: "CHAT" }] }),
      });
      if (res.status === 429) { setMsg({ ok: false, text: "Please wait a moment before sending another message." }); return; }
      if (!res.ok) throw new Error(String(res.status));
      setText("");
      setMsg({ ok: true, text: "Message sent to the class." });
    } catch {
      setMsg({ ok: false, text: "Couldn't send your message. Try again." });
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} className="space-y-2">
      <label htmlFor="ask" className="block text-sm font-semibold">{isHost ? "Reply or chat with the class" : "Chat or ask a question"}</label>
      <div className="flex gap-2">
        <input id="ask" value={text} onChange={(e) => setText(e.target.value)} maxLength={300} disabled={!enabled} autoComplete="off"
          placeholder={enabled ? (isHost ? "Type an answer or message for the class" : "Type a message or question") : "Session has ended"}
          className="min-h-11 min-w-0 flex-1 rounded-md border border-line-strong bg-surface px-3 text-ink placeholder:text-muted" />
        <button className={primaryBtn} disabled={!enabled || busy || !text.trim()}><Send aria-hidden className="h-4 w-4" />Send</button>
      </div>
      <p role="status" className={`min-h-5 text-sm ${msg?.ok ? "text-good" : "text-bad"}`}>{msg?.text}</p>
    </form>
  );
}
