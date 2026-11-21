"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { secondaryBtn } from "@/components/ui";

export default function DeleteTranscriptButton({ sessionId }: { sessionId: string }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function onClick() {
    if (!confirm("Delete every caption line from this lecture? This can't be undone.")) return;
    setBusy(true);
    const res = await fetch(`/api/transcripts?sessionId=${sessionId}`, { method: "DELETE" });
    setBusy(false);
    if (res.ok) router.refresh(); else setError("Couldn't delete the transcript. Try again.");
  }

  return (
    <>
      <button onClick={onClick} disabled={busy} className={`${secondaryBtn} text-bad`}>{busy ? "Deleting…" : "Delete transcript"}</button>
      {error && <p role="alert" className="text-sm text-bad">{error}</p>}
    </>
  );
}
