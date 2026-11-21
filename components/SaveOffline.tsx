"use client";

import { Download } from "lucide-react";
import { useState } from "react";
import { secondaryBtn } from "@/components/ui";

interface Line { t: string; s: string }
const KEY = "offline-transcripts-v1";

/** Saves a transcript on THIS device (in the browser's own storage) so it can be read offline at /offline.html. */
export default function SaveOffline({ id, title, lines }: { id: string; title: string; lines: Line[] }) {
  const [state, setState] = useState<"idle" | "saved" | "failed">("idle");

  function save() {
    try {
      const all: { id: string; title: string; savedAt: number; lines: Line[] }[] = JSON.parse(localStorage.getItem(KEY) ?? "[]");
      const next = [{ id, title, savedAt: Date.now(), lines }, ...all.filter((t) => t.id !== id)].slice(0, 10); // keep the 10 newest
      localStorage.setItem(KEY, JSON.stringify(next));
      setState("saved");
    } catch { setState("failed"); } // storage full or blocked
  }

  return (
    <span className="inline-flex flex-col items-start gap-1">
      <button type="button" onClick={save} className={secondaryBtn}><Download aria-hidden className="h-4 w-4" />Save for offline reading</button>
      {state === "saved" && <span role="status" className="text-sm font-medium text-good">Saved on this device. <a href="/offline.html" className="underline underline-offset-4">Open saved transcripts</a></span>}
      {state === "failed" && <span role="status" className="text-sm font-medium text-bad">Couldn&apos;t save. Your browser&apos;s storage may be full or blocked.</span>}
    </span>
  );
}
