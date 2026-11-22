"use client";

import { useCallback, useState } from "react";
import SpeechCaptions from "@/components/SpeechCaptions";
import SignTranslator from "@/components/SignTranslator";

const SIZE = { fontScale: 100, highContrast: false };

function Lines({ title, lines, empty }: { title: string; lines: string[]; empty: string }) {
  return (
    <div className="mt-4">
      <h3 className="text-sm font-semibold">{title}</h3>
      <ol role="log" aria-live="polite" className="mt-1 max-h-48 min-h-16 space-y-1 overflow-y-auto rounded border border-line p-3">
        {lines.length === 0 ? <li className="list-none text-sm opacity-70">{empty}</li> : lines.map((l, i) => <li key={i} className="list-none">{l}</li>)}
      </ol>
    </div>
  );
}

export function SpeechDemo() {
  const [lines, setLines] = useState<string[]>([]);
  const onLine = useCallback((t: string) => setLines((p) => [...p, t]), []);
  return (
    <div>
      <SpeechCaptions demo onLine={onLine} initialLang="en-US" whisperEnabled={false} {...SIZE} />
      <Lines title="Finished sentences" lines={lines} empty="Press Start captions and say something. Sentences collect here." />
    </div>
  );
}

export function SignDemo() {
  const [lines, setLines] = useState<string[]>([]);
  const onSentence = useCallback((t: string) => setLines((p) => [...p, t]), []);
  return (
    <div>
      <SignTranslator demo enabled onSentence={onSentence} {...SIZE} />
      <Lines title="Finished sentences" lines={lines} empty="Fingerspell a word, then lower your hand for a few seconds. Sentences collect here." />
    </div>
  );
}
