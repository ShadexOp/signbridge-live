/**
 * Pure logic for the camera coach, kept free of React so it can be unit-tested.
 * The coach asks for a letter and measures how long the person holds the right handshape.
 */
export class HoldDetector {
  private since: number | null = null;
  private lastSeenRight = 0;

  constructor(
    private target: string,
    private opts = { holdMs: 900, confidenceMin: 0.7, graceMs: 250 },
  ) {}

  setTarget(target: string) {
    this.target = target;
    this.since = null;
  }

  /** Feed one frame (or null when no hand). Returns progress 0..1; 1 means the letter was held long enough. */
  update(obs: { label: string; confidence: number } | null, now: number): number {
    const right = !!obs && obs.label === this.target && obs.confidence >= this.opts.confidenceMin;
    if (right) {
      this.since ??= now;
      this.lastSeenRight = now;
    } else if (this.since !== null && now - this.lastSeenRight > this.opts.graceMs) {
      this.since = null; // lost it for longer than the grace period: start over
    }
    if (this.since === null) return 0;
    return Math.min(1, (now - this.since) / this.opts.holdMs);
  }
}

/** Progress is stored in the browser only. Everything is validated because localStorage can hold anything. */
export interface Progress { letters: string[]; words: string[] }
export const EMPTY_PROGRESS: Progress = { letters: [], words: [] };
const KEY = "asl-progress-v1";

export function loadProgress(): Progress {
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) ?? "null");
    const strings = (v: unknown) => (Array.isArray(v) ? v.filter((x): x is string => typeof x === "string").slice(0, 100) : []);
    return raw && typeof raw === "object" ? { letters: strings(raw.letters), words: strings(raw.words) } : EMPTY_PROGRESS;
  } catch {
    return EMPTY_PROGRESS;
  }
}

export function saveProgress(p: Progress) {
  try { localStorage.setItem(KEY, JSON.stringify(p)); } catch { /* storage unavailable: progress just won't persist */ }
}
