"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Mic, Pause } from "lucide-react";
import { LANGUAGES } from "@/lib/languages";
import { startUtteranceRecorder, type RecorderHandle } from "@/lib/audio/utteranceRecorder";

/* The Web Speech API isn't in TypeScript's DOM lib, so declare the parts we use. */
interface SpeechRecognitionResultLike { isFinal: boolean; 0: { transcript: string; confidence: number } }
interface SpeechRecognitionEventLike { resultIndex: number; results: ArrayLike<SpeechRecognitionResultLike> }
interface SpeechRecognitionLike {
  lang: string; continuous: boolean; interimResults: boolean;
  onresult: ((e: SpeechRecognitionEventLike) => void) | null;
  onerror: ((e: { error: string }) => void) | null;
  onend: (() => void) | null;
  start(): void; stop(): void;
}
type SpeechRecognitionCtor = new () => SpeechRecognitionLike;

type Engine = "browser" | "whisper";
interface Segment { text: string; confidence: number; lang: string }

interface Props {
  /** Omit in demo mode. */
  sessionId?: string;
  /** Demo mode: browser engine only, nothing is sent to the server. Finished lines go to onLine. */
  demo?: boolean;
  onLine?: (text: string) => void;
  initialLang: string;
  fontScale: number;
  highContrast: boolean;
  whisperEnabled: boolean;
}

/**
 * Presenter-side captioning. Two interchangeable engines:
 *  - browser: the Web Speech API. Words appear as they are spoken. Needs Chrome/Edge/Safari.
 *  - whisper: open-source Whisper on your own server. Captions appear a second or two after each
 *    pause, usually more accurate, works in any browser with a microphone.
 */
export default function SpeechCaptions({ sessionId = "", demo = false, onLine, initialLang, fontScale, highContrast, whisperEnabled }: Props) {
  const [engine, setEngine] = useState<Engine>("browser");
  const [listening, setListening] = useState(false);
  const [lang, setLang] = useState(initialLang);
  const [interim, setInterim] = useState("");
  const [lastFinal, setLastFinal] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [scale, setScale] = useState(fontScale);
  const [transcribing, setTranscribing] = useState(0);
  const [level, setLevel] = useState(0);

  const recRef = useRef<SpeechRecognitionLike | null>(null);
  const recorderRef = useRef<RecorderHandle | null>(null);
  const wantListening = useRef(false); // Chrome ends recognition after silence; this says whether to restart
  const queue = useRef<Segment[]>([]);
  const flushing = useRef(false);
  const uploads = useRef<Promise<void>>(Promise.resolve()); // keeps Whisper uploads in order
  const levelRef = useRef(0);

  /* ---------- browser engine: batch finished lines to the server ---------- */
  const flush = useCallback(async () => {
    if (flushing.current || queue.current.length === 0) return;
    flushing.current = true;
    const batch = queue.current.splice(0);
    try {
      const res = await fetch("/api/transcripts", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ sessionId, segments: batch.map((s) => ({ ...s, source: "SPEECH" })) }),
      });
      if (!res.ok) throw new Error(String(res.status));
      setError(null);
    } catch {
      queue.current.unshift(...batch); // keep and retry on the next tick
      setError("Captions are showing, but saving is failing. Retrying…");
    } finally {
      flushing.current = false;
    }
  }, [sessionId]);

  useEffect(() => {
    if (demo) return;
    const id = setInterval(flush, 1500);
    return () => clearInterval(id);
  }, [flush, demo]);

  const startBrowser = useCallback(() => {
    const w = window as unknown as { SpeechRecognition?: SpeechRecognitionCtor; webkitSpeechRecognition?: SpeechRecognitionCtor };
    const Ctor = w.SpeechRecognition ?? w.webkitSpeechRecognition;
    if (!Ctor) {
      setError("This browser doesn't support live speech recognition. Use Chrome, Edge or Safari, or switch to Whisper.");
      return;
    }
    const rec = new Ctor();
    rec.lang = lang;
    rec.continuous = true;
    rec.interimResults = true; // word-by-word updates

    rec.onresult = (e) => {
      let interimText = "";
      for (let i = e.resultIndex; i < e.results.length; i++) {
        const r = e.results[i];
        if (r.isFinal) {
          const text = r[0].transcript.trim();
          if (text) { if (demo) onLine?.(text); else queue.current.push({ text, confidence: r[0].confidence, lang }); setLastFinal(text); }
        } else interimText += r[0].transcript;
      }
      setInterim(interimText);
    };
    rec.onerror = (e) => {
      if (e.error === "no-speech" || e.error === "aborted") return;
      if (e.error === "not-allowed" || e.error === "service-not-allowed") {
        wantListening.current = false;
        setListening(false);
        setError("Microphone access is blocked. Allow it in your browser's site settings, then press Start.");
      } else if (e.error === "network") setError("The speech service can't be reached. Check your connection.");
      else setError(`Speech recognition error: ${e.error}`);
    };
    rec.onend = () => {
      setInterim("");
      if (wantListening.current) setTimeout(() => { try { rec.start(); } catch { /* already started */ } }, 250);
      else setListening(false);
    };

    recRef.current = rec;
    wantListening.current = true;
    setError(null);
    try { rec.start(); setListening(true); } catch { setError("Couldn't start the microphone. Try again."); }
  }, [lang, demo, onLine]);

  /* ---------- whisper engine: upload each utterance ---------- */
  const uploadUtterance = useCallback(async (wav: Blob) => {
    const form = new FormData();
    form.set("audio", wav, "utterance.wav");
    form.set("sessionId", sessionId);
    form.set("lang", lang);
    try {
      const res = await fetch("/api/stt", { method: "POST", body: form });
      if (!res.ok) throw new Error(String(res.status));
      const { text } = (await res.json()) as { text: string };
      if (text) setLastFinal(text);
      setError(null);
    } catch {
      setError("Whisper didn't respond. Check that the speech service is running (see README).");
    }
  }, [sessionId, lang]);

  const startWhisper = useCallback(async () => {
    try {
      recorderRef.current = await startUtteranceRecorder({
        onLevel: (rms) => { levelRef.current = rms; },
        onUtterance: (wav) => {
          setTranscribing((n) => n + 1);
          uploads.current = uploads.current.then(() => uploadUtterance(wav)).finally(() => setTranscribing((n) => n - 1));
        },
      });
      wantListening.current = true;
      setListening(true);
      setError(null);
    } catch {
      setError("Microphone access is blocked. Allow it in your browser's site settings, then press Start.");
    }
  }, [uploadUtterance]);

  useEffect(() => {
    if (!listening || engine !== "whisper") return;
    const id = setInterval(() => setLevel(Math.min(1, levelRef.current * 12)), 100);
    return () => clearInterval(id);
  }, [listening, engine]);

  /* ---------- shared controls ---------- */
  const stop = useCallback(async () => {
    wantListening.current = false;
    recRef.current?.stop();
    await recorderRef.current?.stop();
    recorderRef.current = null;
    setListening(false);
    setInterim("");
    setLevel(0);
    void flush();
  }, [flush]);

  useEffect(() => () => {
    wantListening.current = false;
    recRef.current?.stop();
    void recorderRef.current?.stop();
  }, []);

  const toggle = () => (listening ? void stop() : engine === "whisper" ? void startWhisper() : startBrowser());

  const tone = highContrast
    ? "bg-black text-yellow-300 border-yellow-300"
    : "bg-surface text-ink border-line";
  const field = "min-h-11 rounded border border-current bg-transparent px-2 disabled:opacity-60";

  return (
    <div className={`rounded-lg border-2 p-4 ${tone}`}>
      <div className="mb-3 flex flex-wrap items-end gap-3">
        <button
          type="button"
          onClick={toggle}
          aria-pressed={listening}
          className="inline-flex min-h-11 items-center gap-2 rounded-md bg-primary px-4 font-semibold text-on-primary"
        >
          {listening ? <Pause aria-hidden className="h-5 w-5" /> : <Mic aria-hidden className="h-5 w-5" />}
          {listening ? "Pause captions" : "Start captions"}
        </button>

        {whisperEnabled && !demo && (
          <label className="flex flex-col text-sm">
            Recognition engine
            <select value={engine} disabled={listening} onChange={(e) => setEngine(e.target.value as Engine)} className={field}>
              <option value="browser" className="text-black">Browser (word by word)</option>
              <option value="whisper" className="text-black">Whisper (more accurate)</option>
            </select>
          </label>
        )}

        <label className="flex flex-col text-sm">
          Spoken language
          <select value={lang} disabled={listening} onChange={(e) => setLang(e.target.value)} className={field}>
            {LANGUAGES.map((l) => <option key={l.code} value={l.code} className="text-black">{l.label}</option>)}
          </select>
        </label>

        <label className="flex flex-col text-sm">
          Text size: {scale}%
          <input type="range" min={80} max={250} step={10} value={scale} onChange={(e) => setScale(Number(e.target.value))} className="min-h-11" />
        </label>
      </div>

      {/* Presenter preview. Students read the shared feed; this lets the presenter confirm what was heard. */}
      <p className="min-h-[3em] leading-snug" style={{ fontSize: `${1.25 * (scale / 100)}rem` }}>
        <span>{lastFinal}</span> <span className="opacity-70">{interim}</span>
        {!lastFinal && !interim && <span className="opacity-70">{listening ? "Listening…" : "Captions are paused."}</span>}
      </p>

      {listening && engine === "whisper" && (
        <div className="mt-2 flex items-center gap-3 text-sm">
          <div aria-hidden className="h-2 w-32 overflow-hidden rounded bg-current/20">
            <div className="h-full bg-current transition-[width]" style={{ width: `${level * 100}%` }} />
          </div>
          <span>{transcribing > 0 ? "Transcribing…" : "Waiting for speech"}</span>
        </div>
      )}

      <p role="status" className="sr-only">{listening ? "Captions on" : "Captions paused"}</p>
      {error && <p role="alert" className="mt-2 text-sm font-medium text-bad">{error}</p>}
    </div>
  );
}
