"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Camera, CameraOff, Check, RotateCcw } from "lucide-react";
import { LETTERS, PRACTICE_LETTERS, PRACTICE_WORDS, videoSearchUrl } from "@/lib/aslData";
import { EMPTY_PROGRESS, HoldDetector, loadProgress, saveProgress, type Progress } from "@/lib/practice";
import { SignWordBuilder } from "@/lib/signWordBuilder";
import { useHandCamera } from "@/lib/useHandCamera";
import { primaryBtn, secondaryBtn } from "@/components/ui";
import LetterPicture from "@/components/LetterPicture";
import LetterMedia from "@/components/LetterMedia";
import FingerspellPlayer from "@/components/FingerspellPlayer";

type Mode = "letters" | "words";

export default function LearnApp() {
  const [selected, setSelected] = useState("A");
  const [progress, setProgress] = useState<Progress>(EMPTY_PROGRESS);
  const [loaded, setLoaded] = useState(false);
  const [mode, setMode] = useState<Mode>("letters");

  // coach state
  const [target, setTarget] = useState("A");
  const [hold, setHold] = useState(0);
  const [seen, setSeen] = useState<string | null>(null);
  const [done, setDone] = useState(false);
  const [wordIdx, setWordIdx] = useState(0);
  const [typed, setTyped] = useState("");
  const [feedback, setFeedback] = useState<string | null>(null);

  // Refs let the camera callback read the latest values without re-subscribing every frame.
  const detector = useRef(new HoldDetector("A"));
  const builder = useRef(new SignWordBuilder());
  const live = useRef({ mode, target, typed, wordIdx, done });
  live.current = { mode, target, typed, wordIdx, done };

  useEffect(() => { setProgress(loadProgress()); setLoaded(true); }, []);
  useEffect(() => { if (loaded) saveProgress(progress); }, [progress, loaded]);

  const mark = useCallback((kind: "letters" | "words", value: string) => {
    setProgress((p) => (p[kind].includes(value) ? p : { ...p, [kind]: [...p[kind], value] }));
  }, []);

  const word = PRACTICE_WORDS[wordIdx % PRACTICE_WORDS.length];

  const onFrame = useCallback((frame: { handPresent: boolean; label?: string; confidence?: number }, now: number) => {
    const obs = frame.handPresent && frame.label ? { label: frame.label, confidence: frame.confidence ?? 0 } : null;
    setSeen(obs && obs.confidence >= 0.6 ? obs.label : null);
    const s = live.current;
    if (s.done) return;

    if (s.mode === "letters") {
      const p = detector.current.update(obs, now);
      setHold(p);
      if (p >= 1) { setDone(true); mark("letters", s.target); }
    } else {
      for (const e of builder.current.push(obs, now)) {
        if (e.type !== "letter") continue;
        const expected = PRACTICE_WORDS[s.wordIdx % PRACTICE_WORDS.length][s.typed.length];
        if (e.letter === expected) {
          const next = s.typed + e.letter;
          live.current.typed = next;
          setTyped(next); setFeedback(null);
          if (next === PRACTICE_WORDS[s.wordIdx % PRACTICE_WORDS.length]) { setDone(true); mark("words", next); }
        } else {
          setFeedback(`I saw ${e.letter}, but the next letter is ${expected}.`);
        }
      }
    }
  }, [mark]);

  const cam = useHandCamera(onFrame);

  const chooseTarget = (letter: string) => {
    detector.current.setTarget(letter);
    setTarget(letter); setHold(0); setDone(false); setMode("letters");
  };
  const nextLetter = () => {
    const pool = PRACTICE_LETTERS;
    const start = pool.indexOf(target);
    const ordered = [...pool.slice(start + 1), ...pool.slice(0, start)];
    chooseTarget(ordered.find((l) => !progress.letters.includes(l)) ?? ordered[0]);
  };
  const newWord = (i: number) => {
    builder.current.reset();
    setWordIdx(i); setTyped(""); setFeedback(null); setDone(false);
  };
  const switchMode = (m: Mode) => {
    setMode(m); setDone(false); setHold(0);
    if (m === "words") newWord(wordIdx);
  };

  const info = LETTERS.find((l) => l.letter === selected)!;
  const practised = progress.letters.length;
  const total = PRACTICE_LETTERS.length;

  const jumpToPractice = (letter: string) => {
    chooseTarget(letter);
    document.getElementById("practice")?.scrollIntoView({ behavior: "smooth", block: "start" });
  };

  return (
    <div className="space-y-20">
      {/* ---------------- Alphabet ---------------- */}
      <section id="alphabet" aria-labelledby="alphabet-h" className="scroll-mt-24">
        <h2 id="alphabet-h" className="text-3xl font-bold">The alphabet</h2>
        <p className="mt-2 max-w-[60ch] text-muted">Pick a letter to see how to make it. A tick means you have held it correctly on camera.</p>

        <div className="mt-6 grid gap-8 lg:grid-cols-[1fr_1.1fr]">
          <div role="group" aria-label="Letters" className="grid grid-cols-4 content-start gap-2 sm:grid-cols-6 lg:grid-cols-5 xl:grid-cols-6">
            {LETTERS.map(({ letter, motion }) => {
              const got = progress.letters.includes(letter);
              const on = selected === letter;
              return (
                <button
                  key={letter} type="button" onClick={() => setSelected(letter)} aria-pressed={on}
                  aria-label={`${letter}${got ? ", practised" : ""}${motion ? ", needs movement" : ""}`}
                  className={`relative flex flex-col items-center justify-between gap-1 rounded-lg border p-2 ${on ? "border-primary bg-primary text-on-primary" : "border-line-strong bg-surface hover:bg-line"}`}
                >
                  <span className={`flex h-16 w-full items-center justify-center rounded ${on ? "bg-surface" : ""}`}>
                    <LetterPicture letter={letter} animate={false} className="max-h-16 w-auto max-w-full" />
                  </span>
                  <span className="font-display text-xl font-bold leading-none">{letter}</span>
                  {got && <Check aria-hidden className={`absolute right-1 top-1 h-4 w-4 ${on ? "text-on-primary" : "text-good"}`} strokeWidth={3} />}
                </button>
              );
            })}
          </div>

          <div className="rounded-2xl border border-line bg-surface p-6" aria-live="polite">
            <div className="flex flex-col items-center gap-5 sm:flex-row sm:items-start">
              <LetterMedia letter={info.letter} moves={info.motion} />
              <div>
                <h3 className="font-display text-5xl font-extrabold leading-none" aria-hidden>{info.letter}</h3>
                <p className="sr-only">Letter {info.letter}</p>
                <p className="mt-3 text-lg">{info.how}</p>
                <a href={videoSearchUrl(`ASL letter ${info.letter} fingerspelling`)} target="_blank" rel="noopener noreferrer" className="mt-3 inline-block font-medium underline underline-offset-4">
                  Watch videos of {info.letter} (opens a YouTube search)
                </a>
              </div>
            </div>
            {info.similar && info.similar.length > 0 && (
              <p className="mt-4 text-muted">
                Easy to mix up with{" "}
                {info.similar.map((s, i) => (
                  <span key={s}>{i > 0 && ", "}<button type="button" onClick={() => setSelected(s)} className="font-semibold text-ink underline underline-offset-4">{s}</button></span>
                ))}
                . Compare them side by side.
              </p>
            )}
            {info.motion ? (
              <p className="mt-4 rounded-md bg-line p-3 text-sm">This letter is drawn in the air, so the camera coach can&apos;t check it. Practise it with a friend or a mirror.</p>
            ) : (
              <button type="button" onClick={() => jumpToPractice(info.letter)} className={`${primaryBtn} mt-5`}>Practise {info.letter} with the camera</button>
            )}
          </div>
        </div>
      </section>

      {/* ---------------- Watch ---------------- */}
      <section id="watch" aria-labelledby="watch-h" className="scroll-mt-24">
        <h2 id="watch-h" className="text-3xl font-bold">Watch a word being fingerspelled</h2>
        <p className="mb-6 mt-2 max-w-[60ch] text-muted">
          Type a word and see each handshape in turn, at a speed you choose. Double letters get a small pause, and J and Z show their movement.
        </p>
        <FingerspellPlayer />
      </section>

      {/* ---------------- Practice ---------------- */}
      <section id="practice" aria-labelledby="practice-h" className="scroll-mt-24">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <h2 id="practice-h" className="text-3xl font-bold">Practise with your camera</h2>
            <p className="mt-2 max-w-[60ch] text-muted">The coach watches your hand and tells you when the handshape is right. Video stays on your device.</p>
          </div>
          <div className="min-w-48">
            <label htmlFor="prog" className="text-sm font-semibold">{practised} of {total} letters practised</label>
            <progress id="prog" value={practised} max={total} className="block h-2 w-full overflow-hidden rounded [&::-moz-progress-bar]:bg-primary [&::-webkit-progress-bar]:bg-line [&::-webkit-progress-value]:bg-primary" />
          </div>
        </div>

        <div role="tablist" aria-label="Practice type" className="mt-6 inline-flex rounded-lg border border-line-strong p-1">
          {([["letters", "Single letters"], ["words", "Spell a word"]] as const).map(([m, label]) => (
            <button key={m} role="tab" aria-selected={mode === m} onClick={() => switchMode(m)}
              className={`min-h-11 rounded-md px-4 font-medium ${mode === m ? "bg-primary text-on-primary" : "hover:bg-line"}`}>{label}</button>
          ))}
        </div>

        <div className="mt-6 grid gap-6 lg:grid-cols-2">
          <div className="space-y-3">
            <div className="relative">
              <video ref={cam.videoRef} muted playsInline aria-label="Your camera" className="aspect-[4/3] w-full rounded-xl bg-stage object-cover [transform:scaleX(-1)]" />
              <canvas ref={cam.canvasRef} aria-hidden className="pointer-events-none absolute inset-0 h-full w-full rounded-xl object-cover [transform:scaleX(-1)]" />
              {!cam.active && <p className="absolute inset-0 flex items-center justify-center text-stage-ink">Camera is off</p>}
            </div>
            <button type="button" onClick={cam.active ? cam.stop : cam.start} aria-pressed={cam.active} className={primaryBtn}>
              {cam.active ? <><CameraOff aria-hidden className="h-5 w-5" />Stop camera</> : <><Camera aria-hidden className="h-5 w-5" />Start camera</>}
            </button>
            {cam.status && <p role="status" className="font-medium">{cam.status}</p>}
            <p className="text-sm text-muted">Tips: face a window or lamp, keep a plain background behind your hand, hold it about an arm&apos;s length away with the palm toward the camera.</p>
          </div>

          <div className="rounded-2xl border border-line bg-surface p-6">
            {mode === "letters" ? (
              <>
                <p className="text-sm font-semibold">Make this letter</p>
                <div className="mt-2 flex items-center gap-6">
                  <div className="relative h-32 w-32 shrink-0">
                    <svg viewBox="0 0 120 120" className="h-full w-full -rotate-90" aria-hidden>
                      <circle cx="60" cy="60" r="52" fill="none" stroke="var(--line)" strokeWidth="10" />
                      <circle cx="60" cy="60" r="52" fill="none" stroke={done ? "var(--good)" : "var(--primary)"} strokeWidth="10" strokeLinecap="round"
                        strokeDasharray={2 * Math.PI * 52} strokeDashoffset={2 * Math.PI * 52 * (1 - (done ? 1 : hold))} style={{ transition: "stroke-dashoffset .12s linear" }} />
                    </svg>
                    <span className="absolute inset-0 flex items-center justify-center font-display text-6xl font-extrabold">{target}</span>
                  </div>
                  <div className="hidden h-32 w-24 shrink-0 items-center justify-center sm:flex" title={`Copy this handshape for ${target}`}>
                    <LetterPicture letter={target} className="max-h-32 w-auto max-w-full" />
                  </div>
                  <div aria-live="polite">
                    {done ? (
                      <p className="text-xl font-bold text-good">Got it: that&apos;s {target}.</p>
                    ) : !cam.active ? (
                      <p>Start the camera, then hold the letter steady until the ring fills.</p>
                    ) : seen ? (
                      <p>{seen === target ? "That looks right. Hold it…" : `I see ${seen}. Check the description and adjust.`}</p>
                    ) : (
                      <p>Show your hand to the camera.</p>
                    )}
                    <p className="mt-2 text-sm text-muted">{LETTERS.find((l) => l.letter === target)?.how}</p>
                  </div>
                </div>
                <div className="mt-5 flex flex-wrap gap-2">
                  <button type="button" onClick={nextLetter} className={done ? primaryBtn : secondaryBtn}>{done ? "Next letter" : "Skip to next"}</button>
                  {done && <button type="button" onClick={() => chooseTarget(target)} className={secondaryBtn}><RotateCcw aria-hidden className="h-4 w-4" />Try again</button>}
                </div>
                <label htmlFor="pick" className="mt-5 block text-sm font-semibold">Or choose a letter</label>
                <select id="pick" value={target} onChange={(e) => chooseTarget(e.target.value)} className="mt-1 min-h-11 rounded-md border border-line-strong bg-surface px-3">
                  {PRACTICE_LETTERS.map((l) => <option key={l} value={l}>{l}{progress.letters.includes(l) ? " ✓" : ""}</option>)}
                </select>
              </>
            ) : (
              <>
                <p className="text-sm font-semibold">Spell this word</p>
                <p className="mt-2 flex gap-2 font-display text-5xl font-extrabold" aria-label={`Spell ${word}`}>
                  {word.split("").map((c, i) => (
                    <span key={i} className={`flex h-16 w-14 items-center justify-center rounded-lg border-2 ${i < typed.length ? "border-good bg-good/15 text-good" : "border-line-strong"}`}>{c}</span>
                  ))}
                </p>
                {!done && word[typed.length] && (
                  <div className="mt-4 flex items-center gap-3 rounded-lg bg-paper p-3">
                    <LetterPicture letter={word[typed.length]} className="h-20 w-auto" />
                    <p className="text-sm text-muted">Next letter: <strong className="text-ink">{word[typed.length]}</strong>. Copy this handshape.</p>
                  </div>
                )}
                <div aria-live="polite" className="mt-4 min-h-14">
                  {done ? <p className="text-xl font-bold text-good">You spelled {word}.</p>
                    : feedback ? <p className="font-medium text-bad">{feedback}</p>
                    : cam.active ? <p>Sign the next letter: <strong>{word[typed.length]}</strong>. Hold it steady, then move to the next one.</p>
                    : <p>Start the camera, then sign each letter in turn.</p>}
                  {word.includes("LL") && <p className="mt-1 text-sm text-muted">Double letters: lower your hand briefly between the two Ls.</p>}
                </div>
                <div className="mt-4 flex flex-wrap gap-2">
                  <button type="button" onClick={() => newWord(wordIdx + (done ? 1 : 0))} className={secondaryBtn}><RotateCcw aria-hidden className="h-4 w-4" />Start over</button>
                  <button type="button" onClick={() => newWord(wordIdx + 1)} className={done ? primaryBtn : secondaryBtn}>{done ? "Next word" : "Skip word"}</button>
                </div>
                <p className="mt-4 text-sm text-muted">Words spelled so far: {progress.words.length ? progress.words.join(", ") : "none yet"}.</p>
              </>
            )}
          </div>
        </div>

        {practised > 0 && (
          <button type="button" onClick={() => { setProgress(EMPTY_PROGRESS); }} className="mt-4 text-sm text-muted underline underline-offset-4">Reset my progress</button>
        )}
      </section>
    </div>
  );
}
