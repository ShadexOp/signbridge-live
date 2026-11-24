"use client";

import { Pause, Play, RotateCcw } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import LetterPicture from "@/components/LetterPicture";
import { buildSequence, cleanText, MAX_LENGTH, SPEEDS, type Speed } from "@/lib/fingerspell";
import { primaryBtn, secondaryBtn } from "@/components/ui";

const PRESETS = ["HELLO", "THANK YOU", "LEARN", "FRIEND"];

/** Type any word and watch it spelled one handshape at a time. Also useful for hearing people who want to spell to a Deaf friend. */
export default function FingerspellPlayer() {
  const [text, setText] = useState("HELLO");
  const [speed, setSpeed] = useState<Speed>("normal");
  const [playing, setPlaying] = useState(false);
  const [idx, setIdx] = useState(0);

  const clean = cleanText(text);
  const steps = useMemo(() => buildSequence(text, SPEEDS[speed]), [text, speed]);
  const step = steps[idx];

  // Advance after each step's duration.
  useEffect(() => {
    if (!playing) return;
    if (idx >= steps.length - 1) {
      const t = setTimeout(() => setPlaying(false), step?.ms ?? 0); // let the last letter be seen, then stop
      return () => clearTimeout(t);
    }
    const t = setTimeout(() => setIdx((i) => i + 1), step.ms);
    return () => clearTimeout(t);
  }, [playing, idx, steps, step]);

  const play = () => { if (steps.length === 0) return; setIdx(0); setPlaying(true); };
  const change = (value: string) => { setText(value.toUpperCase().replace(/[^A-Z ]/g, "")); setPlaying(false); setIdx(0); };

  return (
    <div className="grid gap-6 lg:grid-cols-[1fr_1.1fr]">
      <div className="space-y-4">
        <div>
          <label htmlFor="word" className="block text-sm font-semibold">Word or name to spell</label>
          <input id="word" value={text} onChange={(e) => change(e.target.value)} maxLength={MAX_LENGTH} autoComplete="off" spellCheck={false}
            className="mt-1 block min-h-11 w-full rounded-md border border-line-strong bg-surface px-3 font-display text-xl font-bold uppercase tracking-wider text-ink" />
          <p className="mt-1 text-sm text-muted">Letters and spaces only, up to {MAX_LENGTH}. Try your own name.</p>
        </div>

        <div className="flex flex-wrap gap-2" aria-label="Examples">
          {PRESETS.map((p) => <button key={p} type="button" onClick={() => change(p)} className="min-h-11 rounded-md border border-line-strong bg-surface px-3 text-sm font-medium hover:bg-line">{p}</button>)}
        </div>

        <div className="flex flex-wrap items-end gap-3">
          <button type="button" onClick={playing ? () => setPlaying(false) : play} disabled={steps.length === 0} className={primaryBtn}>
            {playing ? <><Pause aria-hidden className="h-4 w-4" />Pause</> : <><Play aria-hidden className="h-4 w-4" />Play</>}
          </button>
          <button type="button" onClick={play} disabled={steps.length === 0} className={secondaryBtn}><RotateCcw aria-hidden className="h-4 w-4" />Replay</button>
          <label className="text-sm font-semibold">Speed
            <select value={speed} onChange={(e) => setSpeed(e.target.value as Speed)} className="ml-2 min-h-11 rounded-md border border-line-strong bg-surface px-2 font-normal">
              <option value="slow">Slow</option><option value="normal">Normal</option><option value="fast">Fast</option>
            </select>
          </label>
        </div>

        {/* The whole word, with the current letter highlighted like a subtitle. */}
        <p className="flex flex-wrap gap-1 font-display text-3xl font-extrabold" aria-hidden>
          {clean.split("").map((c, i) => (
            <span key={i} className={`${c === " " ? "w-4" : "min-w-[1.4ch] text-center"} ${step && step.charIndex === i && (playing || idx > 0) ? "mark" : ""}`}>{c === " " ? "" : c}</span>
          ))}
        </p>
        <p role="status" className="sr-only">{playing && step?.kind === "letter" ? `Letter ${step.letter}` : ""}</p>
      </div>

      <div className="flex min-h-80 items-center justify-center rounded-2xl border border-line bg-surface p-6">
        {step?.kind === "letter" ? (
          <div className="text-center">
            <LetterPicture key={`${idx}-${step.letter}`} letter={step.letter} className="mx-auto h-64 w-auto max-w-full" />
            <p className="mt-2 font-display text-5xl font-extrabold" aria-hidden>{step.letter}</p>
          </div>
        ) : step?.kind === "gap" ? (
          <p className="text-muted">Same letter again…</p>
        ) : step?.kind === "space" ? (
          <p className="text-muted">Pause between words</p>
        ) : (
          <p className="text-muted">Type a word and press Play.</p>
        )}
      </div>
    </div>
  );
}
