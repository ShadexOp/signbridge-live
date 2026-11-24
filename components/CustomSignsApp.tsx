"use client";

import { Camera, CameraOff, Circle, Trash2 } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { deleteCustomSign, saveCustomSign } from "@/actions/customSigns";
import { classify, parseSamples, prepare, prepareTwoHand, serializeSamples, TwoHandSegmenter, type HandFrame, type Sequence, type Template } from "@/lib/customSigns";
import { useHandCamera } from "@/lib/useHandCamera";
import { Field, inputCls, primaryBtn, secondaryBtn } from "@/components/ui";

interface SavedSign { id: string; word: string; samples: string }
type Phase = "idle" | "countdown" | "recording";

const MAX_RECORD_MS = 4500;
const WANT_SAMPLES = 3;

export default function CustomSignsApp({ initial }: { initial: SavedSign[] }) {
  const [signs, setSigns] = useState(initial);
  const [word, setWord] = useState("");
  const [phase, setPhase] = useState<Phase>("idle");
  const [count, setCount] = useState(3);
  const [samples, setSamples] = useState<Sequence[]>([]);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const [heard, setHeard] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const phaseRef = useRef<Phase>("idle");
  const recRef = useRef<{ frames: HandFrame[][]; start: number; lastSeen: number }>({ frames: [], start: 0, lastSeen: 0 });
  const segmenter = useRef(new TwoHandSegmenter());
  const countdownRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const heardTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const setPhaseBoth = (p: Phase) => { phaseRef.current = p; setPhase(p); };

  const templates: Template[] = useMemo(
    () => signs.flatMap((s) => { const parsed = parseSamples(s.samples); return parsed ? [{ word: s.word, samples: parsed }] : []; }),
    [signs],
  );
  const templatesRef = useRef(templates);
  templatesRef.current = templates;

  const finishRecording = useCallback(() => {
    const frames = recRef.current.frames;
    const seq = prepareTwoHand(frames) ?? prepare(frames.map((hs) => hs[0]));
    setPhaseBoth("idle");
    if (!seq) { setMessage({ ok: false, text: "That was too short. Keep your hand(s) in view while you sign, then lower them." }); return; }
    setSamples((s) => {
      const dim = seq[0]?.length;
      const compatible = s.length > 0 && s[0][0]?.length === dim ? s : [];
      return [...compatible, seq].slice(-8);
    });
    setMessage({ ok: true, text: "Sample recorded." });
  }, []);

  const onFrame = useCallback((frame: { handPresent: boolean; hand?: HandFrame; hands?: HandFrame[] }, now: number) => {
    const hands: HandFrame[] = frame.hands ?? (frame.hand ? [frame.hand] : []);
    if (phaseRef.current === "recording") {
      const r = recRef.current;
      if (hands.length) { r.frames.push(hands); r.lastSeen = now; }
      const handGone = r.frames.length >= 8 && now - r.lastSeen > 450; // finished: hands came down
      if (handGone || now - r.start > MAX_RECORD_MS) finishRecording();
      return;
    }
    if (phaseRef.current === "idle" && templatesRef.current.length) {
      const seg = segmenter.current.push(hands, now);
      if (seg) {
        const twoSeq = prepareTwoHand(seg);
        const oneSeq = prepare(seg.map((hs) => hs[0]));
        const m = (twoSeq && classify(templatesRef.current, twoSeq)) || (oneSeq && classify(templatesRef.current, oneSeq));
        setHeard(m ? m.word : "No match");
        if (heardTimerRef.current) clearTimeout(heardTimerRef.current);
        heardTimerRef.current = setTimeout(() => setHeard(null), 2500);
      }
    }
  }, [finishRecording]);

  useEffect(() => () => {
    if (countdownRef.current) clearInterval(countdownRef.current);
    if (heardTimerRef.current) clearTimeout(heardTimerRef.current);
  }, []);

  const cam = useHandCamera(onFrame);

  function startRecording() {
    if (!cam.active) { setMessage({ ok: false, text: "Start the camera first." }); return; }
    segmenter.current.reset();
    if (countdownRef.current) clearInterval(countdownRef.current);
    setMessage(null);
    setPhaseBoth("countdown");
    let n = 3; setCount(n);
    countdownRef.current = setInterval(() => {
      n -= 1; setCount(n);
      if (n <= 0) {
        if (countdownRef.current) clearInterval(countdownRef.current);
        countdownRef.current = null;
        recRef.current = { frames: [], start: performance.now(), lastSeen: performance.now() };
        setPhaseBoth("recording");
      }
    }, 1000);
  }

  async function save() {
    setBusy(true);
    const r = await saveCustomSign(word, serializeSamples(samples));
    setBusy(false);
    if (!r.ok) { setMessage({ ok: false, text: r.error }); return; }
    setSigns((prev) => [...prev.filter((s) => s.word !== r.word), { id: r.id, word: r.word, samples: r.samples }]);
    setSamples([]); setWord("");
    setMessage({ ok: true, text: `Saved “${r.word}”. Sign it to the camera to test it.` });
  }

  async function remove(s: SavedSign) {
    if (!confirm(`Delete the sign “${s.word}”?`)) return;
    if (await deleteCustomSign(s.id)) setSigns((prev) => prev.filter((x) => x.id !== s.id));
  }

  return (
    <div className="grid gap-8 lg:grid-cols-2">
      <div className="space-y-3">
        <div className="relative">
          <video ref={cam.videoRef} muted playsInline aria-label="Your camera" className="aspect-[4/3] w-full rounded-xl bg-stage object-cover [transform:scaleX(-1)]" />
          <canvas ref={cam.canvasRef} aria-hidden className="pointer-events-none absolute inset-0 h-full w-full rounded-xl object-cover [transform:scaleX(-1)]" />
          {!cam.active && <p className="absolute inset-0 flex items-center justify-center text-stage-ink">Camera is off</p>}
          {phase === "countdown" && <p className="absolute inset-0 flex items-center justify-center font-display text-8xl font-extrabold text-stage-ink drop-shadow" aria-hidden>{count}</p>}
          {phase === "recording" && <p className="absolute left-3 top-3 inline-flex items-center gap-2 rounded-full bg-bad px-3 py-1 text-sm font-semibold text-white"><Circle aria-hidden className="h-3 w-3 fill-current" />Recording</p>}
          {phase === "idle" && heard && <p className="absolute inset-x-0 bottom-3 mx-auto w-fit rounded-full bg-caption px-4 py-1 text-lg font-bold text-on-caption" role="status">{heard}</p>}
        </div>
        <button type="button" onClick={cam.active ? cam.stop : cam.start} aria-pressed={cam.active} className={primaryBtn}>
          {cam.active ? <><CameraOff aria-hidden className="h-5 w-5" />Stop camera</> : <><Camera aria-hidden className="h-5 w-5" />Start camera</>}
        </button>
        {cam.status && <p role="status" className="font-medium">{cam.status}</p>}
        <p className="text-sm text-muted">With the camera on and no recording in progress, sign any saved word and its name appears on the video.</p>
      </div>

      <div className="space-y-8">
        <section aria-labelledby="teach">
          <h2 id="teach" className="text-2xl font-bold">Teach a new sign</h2>
          <ol className="mb-4 mt-2 list-decimal space-y-1 pl-5 text-sm text-muted">
            <li>Type the word the sign means.</li>
            <li>Press <strong>Record a sample</strong>. After the 3-2-1 countdown, make the sign, then lower your hand.</li>
            <li>Record it <strong>{WANT_SAMPLES} times</strong> in your natural way, then save.</li>
          </ol>
          <Field id="word" label="Word or phrase" hint="For example: thank you">
            <input id="word" value={word} onChange={(e) => setWord(e.target.value)} maxLength={40} className={inputCls} autoComplete="off" />
          </Field>
          <div className="mt-3 flex flex-wrap items-center gap-3">
            <button type="button" onClick={startRecording} disabled={phase !== "idle" || word.trim().length < 2 || samples.length >= 8} className={secondaryBtn}>
              {phase === "idle" ? "Record a sample" : phase === "countdown" ? "Get ready…" : "Recording…"}
            </button>
            <span className="text-sm" aria-live="polite">{samples.length} of {WANT_SAMPLES} samples</span>
            <button type="button" onClick={() => setSamples([])} disabled={!samples.length} className="text-sm underline underline-offset-4 disabled:opacity-40">Start over</button>
          </div>
          <button type="button" onClick={save} disabled={busy || samples.length < 2 || word.trim().length < 2} className={`${primaryBtn} mt-4`}>{busy ? "Saving…" : "Save this sign"}</button>
          {message && <p role="status" className={`mt-3 text-sm font-medium ${message.ok ? "text-good" : "text-bad"}`}>{message.text}</p>}
        </section>

        <section aria-labelledby="mine">
          <h2 id="mine" className="text-2xl font-bold">My signs</h2>
          {signs.length === 0 ? <p className="mt-2 text-muted">You haven&apos;t taught any signs yet.</p> : (
            <ul className="mt-3 divide-y divide-line border-y border-line">
              {signs.map((s) => (
                <li key={s.id} className="flex items-center justify-between py-3">
                  <span className="font-display text-lg font-bold">{s.word}</span>
                  <button type="button" onClick={() => remove(s)} className="inline-flex min-h-11 items-center gap-1 px-2 text-sm text-bad underline underline-offset-4"><Trash2 aria-hidden className="h-4 w-4" />Delete<span className="sr-only"> {s.word}</span></button>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </div>
  );
}
