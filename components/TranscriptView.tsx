"use client";

import { Check, Copy, Search } from "lucide-react";
import { useMemo, useState } from "react";
import { secondaryBtn } from "@/components/ui";

export interface Line {
  id: string;
  text: string;
  source: string;
  speaker: string | null;
  flagged: boolean;
  deleted?: boolean;
  deletedByName?: string | null;
}

function highlight(text: string, q: string): React.ReactNode {
  if (!q) return text;
  const i = text.toLowerCase().indexOf(q.toLowerCase());
  if (i < 0) return text;
  return <>{text.slice(0, i)}<mark className="mark">{text.slice(i, i + q.length)}</mark>{highlight(text.slice(i + q.length), q)}</>;
}

/** Transcript with search and copy. Flagged lines get a bar; sign, question, and deleted lines are labelled. */
export default function TranscriptView({ lines, hostName, canSeeDeletedOriginal = false }: { lines: Line[]; hostName?: string; canSeeDeletedOriginal?: boolean }) {
  const [q, setQ] = useState("");
  const [copied, setCopied] = useState(false);
  const shown = useMemo(() => (q.trim() ? lines.filter((l) => !l.deleted && l.text.toLowerCase().includes(q.trim().toLowerCase())) : lines), [lines, q]);

  async function copy() {
    const text = lines.map((l) => {
      if (l.deleted) {
        const note = `deleted by ${l.deletedByName ?? "user"}`;
        return canSeeDeletedOriginal && l.text ? `[${note}: ${l.text}]` : `[${note}]`;
      }
      if (l.source === "SPEECH") return hostName && l.speaker && l.speaker !== hostName ? `[${l.speaker}] ${l.text}` : l.text;
      return `[${l.source === "SIGN" ? "sign" : "question"}${l.speaker ? `: ${l.speaker}` : ""}] ${l.text}`;
    }).join("\n");
    try { await navigator.clipboard.writeText(text); setCopied(true); setTimeout(() => setCopied(false), 2000); } catch { /* clipboard blocked */ }
  }

  return (
    <div>
      <div className="mb-4 flex flex-wrap items-end gap-3">
        <div className="min-w-60 flex-1">
          <label htmlFor="tsearch" className="block text-sm font-semibold">Search this transcript</label>
          <div className="relative mt-1">
            <Search aria-hidden className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted" />
            <input id="tsearch" type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Find a word or phrase"
              className="min-h-11 w-full rounded-md border border-line-strong bg-surface pl-9 pr-3 text-ink placeholder:text-muted" />
          </div>
        </div>
        <button type="button" onClick={copy} className={secondaryBtn}>{copied ? <><Check aria-hidden className="h-4 w-4" />Copied</> : <><Copy aria-hidden className="h-4 w-4" />Copy transcript</>}</button>
      </div>
      <p role="status" className="mb-3 text-sm text-muted">{q.trim() ? `${shown.length} of ${lines.length} lines match` : `${lines.length} lines`}</p>

      {shown.length === 0 ? <p>{lines.length === 0 ? "No captions were recorded for this lecture." : "No lines match your search."}</p> : (
        <ol className="space-y-2 text-lg leading-relaxed">
          {shown.map((l) => (
            <li key={l.id} className={l.flagged ? "border-l-4 border-primary pl-3" : "pl-4"}>
              {l.deleted ? (
                <span className="italic opacity-75">
                  {canSeeDeletedOriginal ? (
                    <>
                      <span className="mr-2 rounded border border-current px-1 text-xs not-italic">Deleted by {l.deletedByName ?? "user"}</span>
                      {l.text}
                    </>
                  ) : (
                    `(Deleted by ${l.deletedByName ?? "user"})`
                  )}
                </span>
              ) : (
                <>
                  {l.source !== "SPEECH"
                    ? <span className="mr-2 rounded border border-current px-1 text-xs">{l.source === "SIGN" ? "Sign" : hostName && l.speaker === hostName ? "Teacher" : "Chat"}{l.speaker ? ` · ${l.speaker}` : ""}</span>
                    : hostName && l.speaker && l.speaker !== hostName && <span className="mr-2 rounded border border-current px-1 text-xs">Speech · {l.speaker}</span>}
                  {highlight(l.text, q.trim())}
                </>
              )}
              {l.flagged && <span className="sr-only"> (flagged)</span>}
            </li>
          ))}
        </ol>
      )}
    </div>
  );
}
