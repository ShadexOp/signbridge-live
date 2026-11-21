"use client";

import { Mail } from "lucide-react";
import { useRouter } from "next/navigation";
import { useActionState, useEffect, useState } from "react";
import { emailTranscript, renameClassroom, type FormState } from "@/actions/sessions";
import { Field, inputCls, primaryBtn, secondaryBtn } from "@/components/ui";

/** Re-checks the page every few seconds. Used in the waiting room, so students are let in when the lecture goes live. */
export function AutoRefresh({ seconds = 15 }: { seconds?: number }) {
  const router = useRouter();
  useEffect(() => {
    const id = setInterval(() => { if (document.visibilityState === "visible") router.refresh(); }, seconds * 1000);
    return () => clearInterval(id);
  }, [router, seconds]);
  return null;
}

export function EmailTranscriptButton({ sessionId }: { sessionId: string }) {
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  async function send() {
    setBusy(true); setMsg(null);
    const r = await emailTranscript(sessionId);
    setBusy(false); setMsg({ ok: r.ok, text: r.message });
  }
  return (
    <span className="inline-flex flex-col items-start gap-1">
      <button type="button" onClick={send} disabled={busy} className={secondaryBtn}><Mail aria-hidden className="h-4 w-4" />{busy ? "Sending…" : "Email me this transcript"}</button>
      {msg && <span role="status" className={`text-sm font-medium ${msg.ok ? "text-good" : "text-bad"}`}>{msg.text}</span>}
    </span>
  );
}

export function RenameForm({ sessionId, title }: { sessionId: string; title: string }) {
  const [state, action, pending] = useActionState<FormState, FormData>(renameClassroom, {});
  return (
    <form action={action} className="flex flex-wrap items-end gap-2">
      <input type="hidden" name="sessionId" value={sessionId} />
      <div className="min-w-56 flex-1"><Field id="rename" label="Lecture title" error={state.error}><input id="rename" name="title" defaultValue={title} minLength={3} maxLength={100} className={inputCls} /></Field></div>
      <button className={primaryBtn} disabled={pending}>{pending ? "Saving…" : "Rename"}</button>
    </form>
  );
}
