"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Camera, CameraOff, Delete, Eraser, Send, Space } from "lucide-react";
import type { AslClassifier } from "@/lib/signClassifier";
import { SignWordBuilder, type BuilderEvent } from "@/lib/signWordBuilder";
import { classify, parseSamples, prepare, prepareTwoHand, TwoHandSegmenter, type HandFrame, type Template } from "@/lib/customSigns";
import { GestureRecognizer } from "@/lib/gestureRecognizer";
import { checkRecognitionAssets, describeCameraError, drawHand } from "@/lib/signCamera";

interface Props {
  /** Omit in demo mode. */
  sessionId?: string;
  /** Demo mode: nothing is sent to a server. Finished sentences go to onSentence. */
  demo?: boolean;
  onSentence?: (text: string) => void;
  /** Whole-word signs this person taught the app (see /signs). Recognised alongside the alphabet. */
  customSigns?: { word: string; samples: string }[];
  enabled: boolean;
  fontScale: number;
  highContrast: boolean;
}

const FRAME_MS = 66; // ~15 fps

/**
 * Webcam -> hand landmarks -> ASL letter -> words -> sentence.
 * In a live classroom, finished sentences are posted to the class as "Sign" lines.
 * In demo mode, everything stays on the device.
 */
export default function SignTranslator({ sessionId = "", demo = false, onSentence, customSigns = [], enabled, fontScale, highContrast }: Props) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const classifierRef = useRef<AslClassifier | null>(null);
  const builderRef = useRef(new SignWordBuilder());
  const gestureRef = useRef(new GestureRecognizer());
  const segmenter = useRef(new TwoHandSegmenter());
  const heardTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const templates: Template[] = useMemo(
    () => customSigns.flatMap((s) => { const parsed = parseSamples(s.samples); return parsed ? [{ word: s.word, samples: parsed }] : []; }),
    [customSigns],
  );
  const templatesRef = useRef(templates);
  const [useGestures, setUseGestures] = useState(true);
  const useGesturesRef = useRef(true);
  const [useTaught, setUseTaught] = useState(true);
  const useTaughtRef = useRef(true);
  useEffect(() => {
    templatesRef.current = templates;
    useGesturesRef.current = useGestures;
    useTaughtRef.current = useTaught;
  }, [templates, useGestures, useTaught]);
  const [taughtHeard, setTaughtHeard] = useState<string | null>(null);

  const [active, setActive] = useState(false);
  const [status, setStatus] = useState<string | null>(null);
  const [text, setText] = useState("");
  const [pending, setPending] = useState<string | null>(null);
  const [handCount, setHandCount] = useState(0);
  const [liveWord, setLiveWord] = useState<string | null>(null);
  const [sent, setSent] = useState<string | null>(null);
  const [guess, setGuess] = useState<{ label: string; confidence: number } | null>(null);

  const showRecognised = useCallback((word: string) => {
    setTaughtHeard(word);
    if (heardTimerRef.current) clearTimeout(heardTimerRef.current);
    heardTimerRef.current = setTimeout(() => setTaughtHeard(null), 2500);
  }, []);

  const send = useCallback(async (sentence: string) => {
    if (demo) { onSentence?.(sentence); setSent(sentence); return; }
    try {
      const res = await fetch("/api/transcripts", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ sessionId, segments: [{ text: sentence, source: "SIGN", lang: "ase" }] }),
      });
      if (!res.ok) throw new Error(String(res.status));
      setSent(sentence);
      setStatus(null);
    } catch {
      setStatus("Couldn't send to the class. Your text is still here; press Send to try again.");
    }
  }, [sessionId, demo, onSentence]);

  const handle = useCallback((events: BuilderEvent[]) => {
    for (const e of events) if (e.type === "sentence") void send(e.text);
  }, [send]);

  const clearOverlay = () => drawHand(canvasRef.current, videoRef.current);

  const stop = useCallback(() => {
    streamRef.current?.getTracks().forEach((t) => t.stop());
    streamRef.current = null;
    gestureRef.current.reset();
    segmenter.current.reset();
    setActive(false);
    setHandCount(0);
    setLiveWord(null);
    setPending(null);
    setGuess(null);
    clearOverlay();
  }, []);

  const draw = (landmarks?: { x: number; y: number }[] | { x: number; y: number }[][]) => drawHand(canvasRef.current, videoRef.current, landmarks);

  const start = useCallback(async () => {
    try {
      setStatus("Checking recognition files…");
      const problem = await checkRecognitionAssets();
      if (problem) { setStatus(problem); return; }
      setStatus("Loading recognition model…");
      const { AslClassifier } = await import("@/lib/signClassifier");
      if (!classifierRef.current) {
        classifierRef.current = new AslClassifier();
        await classifierRef.current.load();
      }
      const stream = await navigator.mediaDevices.getUserMedia({ video: { width: 640, height: 480, facingMode: "user" }, audio: false });
      streamRef.current = stream;
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        // A restart can interrupt a pending play(); that's harmless, so only real failures propagate.
        await videoRef.current.play().catch((e: unknown) => { if (!(e instanceof DOMException && e.name === "AbortError")) throw e; });
      }
      setActive(true);
      setStatus(null);
    } catch (e) {
      stop();
      classifierRef.current = null;
      console.error("sign start failed", e);
      setStatus(describeCameraError(e));
    }
  }, [stop]);

  useEffect(() => {
    if (!active || !enabled) {
      streamRef.current?.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
      return;
    }
    let stopped = false;
    let timer: ReturnType<typeof setTimeout>;
    const builder = builderRef.current;

    const loop = async () => {
      if (stopped) return;
      try {
        const video = videoRef.current;
        const frame = video && (await classifierRef.current?.classify(video));
        if (frame) {
          const obs = frame.handPresent && frame.label ? { label: frame.label, confidence: frame.confidence ?? 0 } : null;
          const now = performance.now();

          const gesture = useGesturesRef.current ? gestureRef.current.push(frame.rawHands ?? [], now) : { recognized: null, liveLabel: null };
          if (gesture.recognized) {
            handle(builder.insertWord(gesture.recognized, now));
            showRecognised(gesture.recognized);
          }
          // Suppress letter spelling while holding a distinct word pose like "I love you" or "Help".
          handle(builder.push(gesture.liveLabel ? null : obs, now));

          // Taught whole-word signs (1-hand or 2-hand): segment movement and match against saved samples.
          if (templatesRef.current.length && useTaughtRef.current) {
            const hands: HandFrame[] = frame.hands ?? (frame.hand ? [frame.hand] : []);
            const seg = segmenter.current.push(hands, now);
            if (seg) {
              const twoSeq = prepareTwoHand(seg);
              const oneSeq = prepare(seg.map((hs) => hs[0]));
              const m = (twoSeq && classify(templatesRef.current, twoSeq)) || (oneSeq && classify(templatesRef.current, oneSeq));
              if (m) {
                handle(builder.insertWord(m.word, now));
                showRecognised(m.word);
              }
            }
          }
          setHandCount(frame.handCount ?? (frame.handPresent ? 1 : 0));
          setLiveWord(gesture.liveLabel);
          setGuess(gesture.liveLabel ? null : obs);
          setPending(builder.pending);
          setText(builder.text);
          draw(frame.allLandmarks ?? frame.landmarks);
        }
      } catch (e) {
        console.error("sign frame failed", e);
      }
      timer = setTimeout(loop, FRAME_MS);
    };
    loop();
    return () => { stopped = true; clearTimeout(timer); };
  }, [active, enabled, handle, showRecognised]);

  useEffect(() => () => {
    if (heardTimerRef.current) clearTimeout(heardTimerRef.current);
    stop();
    classifierRef.current?.dispose();
  }, [stop]);

  const running = active && enabled;
  const b = builderRef.current;
  const tone = highContrast
    ? "bg-black text-yellow-300 border-yellow-300"
    : "bg-surface text-ink border-line";
  const btn = "inline-flex min-h-11 items-center gap-2 rounded-md border border-current px-3 text-sm disabled:opacity-50";
  const pct = guess ? Math.round(guess.confidence * 100) : 0;

  return (
    <div className={`space-y-3 rounded-lg border-2 p-4 ${tone}`}>
      <div className="relative">
        <video
          ref={videoRef} muted playsInline aria-label="Camera preview for sign recognition"
          className="aspect-[4/3] w-full rounded bg-stage object-cover [transform:scaleX(-1)]"
        />
        {/* Green/blue skeletons drawn over the hands: if you can see them, tracking works. */}
        <canvas ref={canvasRef} aria-hidden className="pointer-events-none absolute inset-0 h-full w-full rounded object-cover [transform:scaleX(-1)]" />
        {!running && <p className="absolute inset-0 flex items-center justify-center text-sm text-stage-ink">Camera is off</p>}
      </div>

      <div className="flex flex-wrap gap-2">
        <button
          type="button" disabled={!enabled} onClick={running ? stop : start} aria-pressed={running}
          className="inline-flex min-h-11 items-center gap-2 rounded-md bg-primary px-4 font-semibold text-on-primary disabled:opacity-50"
        >
          {running ? <CameraOff aria-hidden className="h-5 w-5" /> : <Camera aria-hidden className="h-5 w-5" />}
          {running ? "Stop camera" : "Start camera"}
        </button>
      </div>

      {/* Live detection readout: what the model currently thinks, and how sure it is. */}
      <div aria-live="off" className="rounded border border-current/40 p-3">
        <p className="text-sm">
          {!running ? "Camera is off."
            : handCount >= 2 ? "2 hands detected"
            : handCount === 1 ? "Hand detected"
            : "No hand in view. Hold one or both hands up toward the camera."}
        </p>
        <div className="mt-1 flex items-center gap-3">
          <span className={`${liveWord ? "min-w-24 text-lg" : "w-12 text-4xl"} text-center font-bold`} aria-label={liveWord ? `Current sign ${liveWord}` : guess ? `Current guess ${guess.label}` : "No guess"}>
            {liveWord ?? guess?.label ?? "–"}
          </span>
          <div className="flex-1">
            <div aria-hidden className="h-3 overflow-hidden rounded bg-current/20"><div className="h-full bg-current" style={{ width: `${liveWord ? 100 : pct}%` }} /></div>
            <p className="mt-1 text-xs">
              {liveWord ? `Holding word sign: ${liveWord}` : guess ? `${pct}% sure${pending ? ` · holding ${pending}` : ""}` : "Waiting for a hand"}
            </p>
          </div>
        </div>
      </div>

      <div className="space-y-1 text-sm">
        <label className="inline-flex min-h-8 items-center gap-2"><input type="checkbox" checked={useGestures} onChange={(e) => setUseGestures(e.target.checked)} /> Recognise everyday word signs (Hello, Thank you, Help, Stop, More, Understand, I love you…)</label>
        {templates.length > 0 && (
          <label className="flex min-h-8 items-center gap-2"><input type="checkbox" checked={useTaught} onChange={(e) => setUseTaught(e.target.checked)} /> Recognise the {templates.length} sign{templates.length === 1 ? "" : "s"} I taught</label>
        )}
        {taughtHeard && <p role="status" className="mt-1 inline-block rounded bg-caption px-2 py-0.5 font-semibold text-on-caption">Recognised: {taughtHeard}</p>}
      </div>

      <div>
        <p id="sign-label" className="text-sm font-medium">Signed text</p>
        <output
          aria-labelledby="sign-label" aria-live="polite"
          className="mt-1 block min-h-16 break-words rounded border border-current/40 p-2"
          style={{ fontSize: `${1.25 * (fontScale / 100)}rem` }}
        >
          {text || <span className="opacity-70">Hold a letter steady for a moment to add it. Lower your hand to finish a word.</span>}
        </output>
      </div>

      <div className="flex flex-wrap gap-2">
        <button type="button" className={btn} onClick={() => { handle(b.space()); setText(b.text); }}><Space aria-hidden className="h-4 w-4" />Space</button>
        <button type="button" className={btn} onClick={() => { b.backspace(); setText(b.text); }}><Delete aria-hidden className="h-4 w-4" />Delete letter</button>
        <button type="button" className={btn} disabled={!enabled || !text} onClick={() => { handle(b.flush()); setText(b.text); }}><Send aria-hidden className="h-4 w-4" />{demo ? "Finish sentence" : "Send to class"}</button>
        <button type="button" className={btn} onClick={() => { b.reset(); setText(""); setSent(null); }}><Eraser aria-hidden className="h-4 w-4" />Clear</button>
      </div>

      {sent && !demo && <p role="status" className="text-sm">Sent to class: “{sent}”</p>}
      {status && <p role="status" className="text-sm font-medium">{status}</p>}
      <p className="text-xs opacity-80">Tracks 1 or 2 hands for the ASL alphabet, everyday word signs (Hello, Thank you, Please, Sorry, Yes, No, Help, Stop, More, All done, Understand, Water, I love you), and signs you teach.</p>
    </div>
  );
}
