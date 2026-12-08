"use client";

import { useCallback, useEffect, useRef, useState, useSyncExternalStore, useTransition } from "react";
import { Flag, Keyboard, Languages, Maximize2, Minus, Plus, Rows3, Trash2, Type } from "lucide-react";
import { toggleFlag } from "@/actions/flags";
import { useClassroomLive } from "@/components/ClassroomLiveProvider";
import { TRANSLATE_TARGETS } from "@/lib/languages";
import type { LogEvent } from "@/lib/transcripts";

interface Props {
  sessionId: string;
  initialFlagged: string[];
  canFlag: boolean;
  live: boolean;
  fontScale: number;
  highContrast: boolean;
  /** Students: remember the last line seen so we can show what they missed when they return. */
  reportSeen?: boolean;
  /** Host name, so non-host speech lines can show who spoke. */
  hostName?: string;
  /** The server has a translation service (TRANSLATE_URL). The browser's own translator is detected separately. */
  translateAvailable?: boolean;
}

type View = "transcript" | "big";
type BrowserTranslator = { translate(text: string): Promise<string> };
type TranslatorCtor = { create(o: { sourceLanguage: string; targetLanguage: string }): Promise<BrowserTranslator> };

function Chip({ log, hostName }: { log: LogEvent; hostName?: string }) {
  if (log.source === "SPEECH") {
    if (!hostName || !log.speaker || log.speaker === hostName) return null;
    return <span className="mr-2 rounded border border-current px-1 align-middle text-[0.6em]">Speech · {log.speaker}</span>;
  }
  if (log.source === "SIGN") {
    return <span className="mr-2 rounded border border-current px-1 align-middle text-[0.6em]">Sign{log.speaker ? ` · ${log.speaker}` : ""}</span>;
  }
  const isTeacherChat = !!hostName && log.speaker === hostName;
  const label = isTeacherChat ? "Teacher" : "Chat";
  return (
    <span className={`mr-2 rounded border px-1 align-middle text-[0.6em] ${isTeacherChat ? "border-primary bg-primary/10 font-semibold" : "border-current"}`}>
      {label}{log.speaker ? ` · ${log.speaker}` : ""}
    </span>
  );
}

const SHORTCUTS: [string, string][] = [
  ["B", "Big captions on or off"],
  ["+  /  −", "Larger or smaller text"],
  ["F", "Full screen (in big captions)"],
  ["T", "Translation on or off"],
  ["?", "Show this list"],
];

/** Caption feed consuming live SSE updates, big-caption view, translation, moderation/deletion, and catch-up reporting. */
export default function LiveCaptionFeed({
  sessionId,
  initialFlagged,
  canFlag,
  live,
  fontScale,
  highContrast,
  reportSeen = false,
  hostName,
  translateAvailable = false,
}: Props) {
  const {
    logs,
    connected,
    ended,
    currentUserId,
    isHost,
    isAdmin,
    canSeeDeletedOriginal,
    deleteMessage,
  } = useClassroomLive();

  const [flagged, setFlagged] = useState(new Set(initialFlagged));
  const [view, setView] = useState<View>("transcript");
  const [scale, setScale] = useState(fontScale);
  const [target, setTarget] = useState("");
  const [translations, setTranslations] = useState<Record<string, string>>({});
  const translationsRef = useRef(translations);
  useEffect(() => { translationsRef.current = translations; }, [translations]);
  const [transError, setTransError] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const builtIn = useSyncExternalStore(
    () => () => {},
    () => typeof (self as unknown as { Translator?: unknown }).Translator !== "undefined",
    () => false,
  );
  const [, startTransition] = useTransition();
  const boxRef = useRef<HTMLDivElement>(null);
  const endRef = useRef<HTMLLIElement>(null);
  const helpRef = useRef<HTMLDialogElement>(null);
  const latestSeqRef = useRef(0);
  const reportedSeq = useRef(0);

  useEffect(() => {
    latestSeqRef.current = logs.at(-1)?.seq ?? 0;
  }, [logs]);

  useEffect(() => {
    if (view === "transcript") endRef.current?.scrollIntoView({ block: "end" });
  }, [logs.length, view]);

  /* ---------- remember how far this student has read ---------- */
  const reportNow = useCallback(() => {
    if (!reportSeen || latestSeqRef.current <= reportedSeq.current) return;
    reportedSeq.current = latestSeqRef.current;
    void fetch(`/api/classrooms/${sessionId}/seen`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ seq: latestSeqRef.current }),
      keepalive: true,
    }).catch(() => {});
  }, [reportSeen, sessionId]);

  useEffect(() => {
    if (!reportSeen) return;
    const id = setInterval(reportNow, 15000);
    const onHide = () => { if (document.visibilityState === "hidden") reportNow(); };
    document.addEventListener("visibilitychange", onHide);
    window.addEventListener("pagehide", reportNow);
    reportNow();
    return () => {
      clearInterval(id);
      document.removeEventListener("visibilitychange", onHide);
      window.removeEventListener("pagehide", reportNow);
      reportNow();
    };
  }, [reportSeen, reportNow]);

  /* ---------- translation ---------- */
  const canTranslate = translateAvailable || builtIn;
  const translatorRef = useRef<{ target: string; t: BrowserTranslator } | null>(null);

  const translateLine = useCallback(async (text: string, to: string): Promise<string | null> => {
    if (builtIn) {
      try {
        if (translatorRef.current?.target !== to) {
          const T = (self as unknown as { Translator: TranslatorCtor }).Translator;
          translatorRef.current = { target: to, t: await T.create({ sourceLanguage: "en", targetLanguage: to }) };
        }
        return await translatorRef.current.t.translate(text);
      } catch { /* fall back to server */ }
    }
    if (!translateAvailable) return null;
    try {
      const res = await fetch("/api/translate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ text, target: to }),
      });
      return res.ok ? ((await res.json()) as { translated: string }).translated : null;
    } catch {
      return null;
    }
  }, [builtIn, translateAvailable]);

  useEffect(() => {
    if (!target) return;
    let cancelled = false;
    (async () => {
      for (const l of logs.slice(-40)) {
        const key = `${l.id}:${target}`;
        if (translationsRef.current[key] !== undefined || l.source === "SIGN" || l.deleted) continue;
        const out = await translateLine(l.text, target);
        if (cancelled) return;
        if (out === null) { setTransError(true); return; }
        setTransError(false);
        setTranslations((prev) => ({ ...prev, [key]: out }));
      }
    })();
    return () => { cancelled = true; };
  }, [logs, target, translateLine]);

  const shown = (l: LogEvent) => (target && !l.deleted ? translations[`${l.id}:${target}`] : undefined);

  /* ---------- keyboard shortcuts ---------- */
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      const el = e.target as HTMLElement | null;
      if (el && (el.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(el.tagName))) return;
      const k = e.key.toLowerCase();
      if (k === "b") setView((v) => (v === "big" ? "transcript" : "big"));
      else if (k === "+" || k === "=") setScale((s) => Math.min(300, s + 20));
      else if (k === "-" || k === "_") setScale((s) => Math.max(80, s - 20));
      else if (k === "f" && view === "big") (document.fullscreenElement ? document.exitFullscreen() : boxRef.current?.requestFullscreen())?.catch?.(() => {});
      else if (k === "t" && canTranslate) setTarget((t) => (t ? "" : "hi"));
      else if (k === "?") helpRef.current?.showModal();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [view, canTranslate]);

  const onFlag = (id: string) => {
    const flip = (prev: Set<string>) => { const n = new Set(prev); if (n.has(id)) n.delete(id); else n.add(id); return n; };
    setFlagged(flip);
    startTransition(async () => { if (!(await toggleFlag(id))) setFlagged(flip); });
  };

  const onDelete = async (l: LogEvent) => {
    setDeletingId(l.id);
    await deleteMessage(l.id);
    setDeletingId(null);
  };

  const renderLine = (l: LogEvent) => {
    if (l.deleted) {
      const who = l.deletedByName ?? "user";
      if (canSeeDeletedOriginal) {
        return (
          <span className="italic opacity-75">
            <span className="mr-2 rounded border border-current px-1 align-middle text-[0.6em] not-italic">
              Deleted by {who}
            </span>
            {l.text || "(empty)"}
          </span>
        );
      }
      return <span className="italic opacity-70">(Deleted by {who})</span>;
    }
    return (
      <>
        <Chip log={l} hostName={hostName} />
        {l.text}
      </>
    );
  };

  const tone = highContrast ? "bg-black text-yellow-300 border-yellow-300" : "bg-surface text-ink border-line";
  const btn = "inline-flex min-h-11 min-w-11 items-center justify-center gap-1 rounded-md border border-current/40 px-2 text-sm hover:bg-line disabled:opacity-40";
  const bigSize = `clamp(1.75rem, ${5 * (scale / 100)}vw, ${4.5 * (scale / 100)}rem)`;

  return (
    <div ref={boxRef} className={`flex flex-col rounded-2xl border-2 ${tone} ${view === "big" ? "min-h-[60vh] [&:fullscreen]:min-h-screen [&:fullscreen]:bg-stage [&:fullscreen]:text-stage-ink" : ""}`}>
      <div className="flex flex-wrap items-center gap-2 border-b border-current/25 px-3 py-2 text-sm">
        <span className="mr-auto pl-1" role="status">{ended ? "Session ended" : live ? (connected ? "Connected" : "Connecting…") : "Saved transcript"}</span>
        {canTranslate && (
          <label className="inline-flex items-center gap-1">
            <Languages aria-hidden className="h-4 w-4" /><span className="sr-only">Translate captions to</span>
            <select value={target} onChange={(e) => { setTarget(e.target.value); setTransError(false); }} className="min-h-11 rounded-md border border-current/40 bg-transparent px-1">
              <option value="" className="text-black">No translation</option>
              {TRANSLATE_TARGETS.map((l) => <option key={l.code} value={l.code} className="text-black">{l.label}</option>)}
            </select>
          </label>
        )}
        <button type="button" className={btn} onClick={() => setScale((s) => Math.max(80, s - 20))} disabled={scale <= 80} aria-label="Smaller text"><Minus aria-hidden className="h-4 w-4" /><Type aria-hidden className="h-4 w-4" /></button>
        <button type="button" className={btn} onClick={() => setScale((s) => Math.min(300, s + 20))} disabled={scale >= 300} aria-label="Larger text"><Plus aria-hidden className="h-4 w-4" /><Type aria-hidden className="h-5 w-5" /></button>
        <button type="button" className={btn} aria-pressed={view === "big"} onClick={() => setView(view === "big" ? "transcript" : "big")}>
          <Rows3 aria-hidden className="h-4 w-4" />{view === "big" ? "Show transcript" : "Big captions"}
        </button>
        {view === "big" && typeof document !== "undefined" && document.fullscreenEnabled && (
          <button type="button" className={btn} onClick={() => (document.fullscreenElement ? document.exitFullscreen() : boxRef.current?.requestFullscreen())}>
            <Maximize2 aria-hidden className="h-4 w-4" />Full screen
          </button>
        )}
        <button type="button" className={btn} onClick={() => helpRef.current?.showModal()} aria-label="Keyboard shortcuts"><Keyboard aria-hidden className="h-4 w-4" /></button>
        <a href={`/api/transcripts?sessionId=${sessionId}&format=txt`} className="px-2 underline underline-offset-4">Download</a>
      </div>
      {target && transError && <p role="status" className="border-b border-current/25 px-4 py-1 text-sm">Translation isn&apos;t available right now. Captions continue in the original language.</p>}

      <div
        role="log" aria-live="polite" aria-relevant="additions" aria-label="Lecture captions" tabIndex={0}
        className={view === "big" ? "flex flex-1 flex-col justify-end gap-4 overflow-hidden p-6 sm:p-10" : "h-[55vh] overflow-y-auto p-4"}
        style={view === "big" ? { fontSize: bigSize, lineHeight: 1.2, fontWeight: 600 } : { fontSize: `${1.2 * (scale / 100)}rem`, lineHeight: 1.5 }}
      >
        {logs.length === 0 && <p className="opacity-70">{live && !ended ? "Waiting for captions to start." : "No captions were recorded."}</p>}

        {view === "big" ? (
          logs.slice(-2).map((l, i, arr) => (
            <p key={l.id} className={i < arr.length - 1 ? "opacity-60" : ""}>
              {renderLine(l)}
              {shown(l) && <span lang={target} className="mt-1 block text-[0.7em] font-medium opacity-90">{shown(l)}</span>}
            </p>
          ))
        ) : (
          <ul className="space-y-3">
            {logs.map((l) => {
              const canDelete = !l.deleted && (isHost || isAdmin || (!!currentUserId && l.authorId === currentUserId));
              return (
                <li key={l.id} className="flex items-start gap-2">
                  <p className="flex-1">
                    {renderLine(l)}
                    {shown(l) && <span lang={target} className="mt-0.5 block text-[0.85em] italic opacity-80">{shown(l)}</span>}
                  </p>
                  <div className="flex shrink-0 items-center">
                    {canFlag && !l.deleted && (
                      <button
                        type="button"
                        onClick={() => onFlag(l.id)}
                        aria-pressed={flagged.has(l.id)}
                        aria-label={flagged.has(l.id) ? "Remove flag from this line" : "Flag this line as important"}
                        className="min-h-11 min-w-11 rounded"
                      >
                        <Flag aria-hidden className="mx-auto h-5 w-5" fill={flagged.has(l.id) ? "currentColor" : "none"} />
                      </button>
                    )}
                    {canDelete && (
                      <button
                        type="button"
                        disabled={deletingId === l.id}
                        onClick={() => void onDelete(l)}
                        aria-label={isHost && l.authorId !== currentUserId ? "Remove student message" : "Delete my message"}
                        title={isHost && l.authorId !== currentUserId ? "Remove message" : "Delete message"}
                        className="min-h-11 min-w-11 rounded text-bad opacity-80 hover:opacity-100 disabled:opacity-40"
                      >
                        <Trash2 aria-hidden className="mx-auto h-4 w-4" />
                      </button>
                    )}
                  </div>
                </li>
              );
            })}
            <li ref={endRef} aria-hidden className="list-none" />
          </ul>
        )}
      </div>

      <dialog ref={helpRef} aria-labelledby="sc-title" className="m-auto max-w-sm rounded-xl border border-line-strong bg-surface p-6 text-ink backdrop:bg-black/50">
        <h2 id="sc-title" className="text-xl font-bold">Keyboard shortcuts</h2>
        <dl className="mt-3 space-y-2">
          {SHORTCUTS.map(([k, d]) => (<div key={k} className="flex items-baseline justify-between gap-4"><dt><kbd className="rounded border border-line-strong bg-paper px-2 py-0.5 font-mono text-sm">{k}</kbd></dt><dd className="text-sm">{d}</dd></div>))}
        </dl>
        <p className="mt-3 text-xs text-muted">Shortcuts pause while you are typing in a box.</p>
        <form method="dialog"><button className="mt-4 min-h-11 rounded-md bg-primary px-5 font-semibold text-on-primary">Close</button></form>
      </dialog>
    </div>
  );
}
