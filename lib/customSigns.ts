/**
 * Teach-the-app signs: whole-word signs recognised by comparing hand movement over time.
 *
 * A person records a sign a few times. Each recording (a run of hand-landmark frames) is turned into a fixed-length
 * sequence of features: the hand shape (the same 63 numbers the alphabet model uses) plus how the wrist moves,
 * relative to where the sign started and scaled by hand size. A live sign is compared with every saved sample using
 * Dynamic Time Warping, which tolerates signing a little faster or slower. The closest word wins if it is close
 * enough and clearly closer than the runner-up.
 *
 * Pure logic with no browser or React code, so it is unit-tested (npm run test:signs).
 */
export interface HandFrame {
  /** The 63 wrist-centred, scale-normalised landmark values (see normalizeLandmarks). */
  shape: number[];
  /** Wrist position in the image, 0..1. */
  x: number;
  y: number;
  /** Hand size in the image (wrist to middle-knuckle distance), used to scale movement. */
  size: number;
}

export const STEPS = 24;      // every sequence is resampled to this many frames
export const MOVE_WEIGHT = 1.6; // how much wrist movement counts relative to finger shape
export const DIM = 63 + 2;
export const DIM_TWO_HAND = DIM * 2;
export type Sequence = number[][]; // STEPS x (DIM or DIM_TWO_HAND)

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

function resample(raw: number[][]): Sequence {
  const out: Sequence = [];
  for (let i = 0; i < STEPS; i++) {
    const t = (i / (STEPS - 1)) * (raw.length - 1);
    const a = Math.floor(t), b = Math.min(raw.length - 1, a + 1), w = t - a;
    out.push(raw[a].map((v, k) => v * (1 - w) + raw[b][k] * w));
  }
  return out;
}

/** Turns a recording into a STEPS x DIM sequence, independent of where in the picture and how fast it was signed. */
export function prepare(frames: HandFrame[]): Sequence | null {
  if (frames.length < 6) return null;
  const mx = frames.reduce((s, f) => s + f.x, 0) / frames.length;
  const my = frames.reduce((s, f) => s + f.y, 0) / frames.length;
  const size = Math.max(0.02, frames.reduce((s, f) => s + f.size, 0) / frames.length);
  const raw = frames.map((f) => [...f.shape, ((f.x - mx) / size) * MOVE_WEIGHT * 0.25, ((f.y - my) / size) * MOVE_WEIGHT * 0.25]);
  return resample(raw);
}

/** Turns a two-hand recording into a STEPS x DIM_TWO_HAND sequence if at least 30% of frames show two hands. */
export function prepareTwoHand(frames: HandFrame[][]): Sequence | null {
  if (frames.length < 6) return null;
  const twoHandFrames = frames.filter((hs) => hs.length >= 2);
  if (twoHandFrames.length / frames.length < 0.3) return null;

  const flat = frames.flat();
  if (!flat.length) return null;
  const mx = flat.reduce((s, f) => s + f.x, 0) / flat.length;
  const my = flat.reduce((s, f) => s + f.y, 0) / flat.length;
  const size = Math.max(0.02, flat.reduce((s, f) => s + f.size, 0) / flat.length);
  const zeroHand = new Array<number>(DIM).fill(0);

  const encode = (f: HandFrame) => [...f.shape, ((f.x - mx) / size) * MOVE_WEIGHT * 0.25, ((f.y - my) / size) * MOVE_WEIGHT * 0.25];
  const raw = frames.map((hs) => {
    const sorted = [...hs].sort((a, b) => a.x - b.x);
    const left = sorted[0] ? encode(sorted[0]) : zeroHand;
    const right = sorted[1] ? encode(sorted[1]) : zeroHand;
    return [...left, ...right];
  });
  return resample(raw);
}

const frameDist = (a: number[], b: number[]) => {
  let s = 0;
  for (let k = 0; k < a.length; k++) { const d = a[k] - b[k]; s += d * d; }
  return Math.sqrt(s) / Math.sqrt(a.length) * 4; // scaled so "same sign" is about 0.2-0.6 and "different" above 1
};

/** DTW distance with a Sakoe-Chiba band, normalised by path length. */
export function dtw(a: Sequence, b: Sequence, band = 5): number {
  const n = a.length, m = b.length, INF = 1e9;
  const D = Array.from({ length: n + 1 }, () => new Array<number>(m + 1).fill(INF));
  D[0][0] = 0;
  for (let i = 1; i <= n; i++) {
    for (let j = Math.max(1, i - band); j <= Math.min(m, i + band); j++) {
      D[i][j] = frameDist(a[i - 1], b[j - 1]) + Math.min(D[i - 1][j], D[i][j - 1], D[i - 1][j - 1]);
    }
  }
  return D[n][m] / (n + m);
}

export interface Template { word: string; samples: Sequence[] }
export interface Match { word: string; distance: number; margin: number }

const MIN_THRESHOLD = 0.3, MAX_THRESHOLD = 0.9, SINGLE_SAMPLE_THRESHOLD = 0.6;

/** How close a live sign must be to count as this word, learned from how much the person's own samples vary. */
export function thresholdFor(samples: Sequence[]): number {
  if (samples.length < 2) return SINGLE_SAMPLE_THRESHOLD;
  const d: number[] = [];
  for (let i = 0; i < samples.length; i++) for (let j = i + 1; j < samples.length; j++) d.push(dtw(samples[i], samples[j]));
  const mean = d.reduce((s, v) => s + v, 0) / d.length;
  return clamp(mean * 2.2, MIN_THRESHOLD, MAX_THRESHOLD);
}

/** The best matching word, or null if nothing is close enough or two words are too close to call. */
export function classify(templates: Template[], seq: Sequence): Match | null {
  const dim = seq[0]?.length;
  if (!dim) return null;
  const scored = templates
    .filter((t) => t.samples.length && t.samples[0]?.[0]?.length === dim)
    .map((t) => ({ word: t.word, distance: Math.min(...t.samples.map((s) => dtw(seq, s))), limit: thresholdFor(t.samples) }))
    .sort((a, b) => a.distance - b.distance);
  const best = scored[0];
  if (!best || best.distance > best.limit) return null;
  const second = scored[1];
  const margin = second ? second.distance / Math.max(best.distance, 1e-6) : Infinity;
  if (second && margin < 1.2) return null; // too close to call: better to say nothing than guess wrong
  return { word: best.word, distance: best.distance, margin };
}

/**
 * Cuts a live stream of frames into separate signs: a sign starts when a hand appears and ends when it has been
 * gone for a moment. Very short blips are ignored; very long ones are cut so a hand left in view can't grow forever.
 */
export class SignSegmenter {
  private buf: HandFrame[] = [];
  private lastSeen = 0;
  constructor(private opts = { gapMs: 380, minFrames: 8, maxFrames: 100 }) {}

  /** Feed a frame (or null when no hand). Returns a finished segment when one just ended. */
  push(frame: HandFrame | null, now: number): HandFrame[] | null {
    if (frame) {
      this.buf.push(frame);
      this.lastSeen = now;
      if (this.buf.length >= this.opts.maxFrames) return this.take();
      return null;
    }
    if (this.buf.length && now - this.lastSeen >= this.opts.gapMs) return this.take();
    return null;
  }
  get recording() { return this.buf.length > 0; }
  reset() { this.buf = []; }
  private take() { const seg = this.buf; this.buf = []; return seg.length >= this.opts.minFrames ? seg : null; }
}

/** Same segmentation for 1- or 2-hand frame streams. */
export class TwoHandSegmenter {
  private buf: HandFrame[][] = [];
  private lastSeen = 0;
  constructor(private opts = { gapMs: 380, minFrames: 8, maxFrames: 100 }) {}

  push(hands: HandFrame[], now: number): HandFrame[][] | null {
    if (hands.length > 0) {
      this.buf.push(hands);
      this.lastSeen = now;
      if (this.buf.length >= this.opts.maxFrames) return this.take();
      return null;
    }
    if (this.buf.length && now - this.lastSeen >= this.opts.gapMs) return this.take();
    return null;
  }
  get recording() { return this.buf.length > 0; }
  reset() { this.buf = []; }
  private take() { const seg = this.buf; this.buf = []; return seg.length >= this.opts.minFrames ? seg : null; }
}

/* ---------- storage ---------- */

const round = (v: number) => Math.round(v * 1000) / 1000;
export const serializeSamples = (samples: Sequence[]) => JSON.stringify(samples.map((s) => s.map((f) => f.map(round))));

export const MAX_SAMPLES = 8;

/** Validates what comes back from storage or from a browser: right shape, finite numbers, sane size. */
export function parseSamples(json: string): Sequence[] | null {
  if (json.length > 400_000) return null;
  try {
    const v = JSON.parse(json);
    if (!Array.isArray(v) || v.length < 1 || v.length > MAX_SAMPLES) return null;
    let dim: number | null = null;
    for (const s of v) {
      if (!Array.isArray(s) || s.length !== STEPS) return null;
      for (const f of s) {
        if (!Array.isArray(f) || (f.length !== DIM && f.length !== DIM_TWO_HAND)) return null;
        if (dim === null) dim = f.length;
        else if (f.length !== dim) return null;
        for (const n of f) if (typeof n !== "number" || !Number.isFinite(n) || Math.abs(n) > 20) return null;
      }
    }
    return v as Sequence[];
  } catch {
    return null;
  }
}

export const cleanWord = (w: string) => w.trim().replace(/\s+/g, " ").slice(0, 40);
