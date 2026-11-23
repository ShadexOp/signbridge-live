/**
 * Rule-based recognizer for everyday ASL word signs (1-hand and 2-hand),
 * running directly on MediaPipe 21-landmark 3D/2D hand points.
 *
 * Designed to avoid false triggers during static A-Z fingerspelling:
 *  - "I love you" uses a distinct static handshape (thumb + index + pinky up) not in A-Z.
 *  - "Help" requires 2 hands (flat palm + thumbs-up fist together).
 *  - Dynamic signs ("Hello", "Thank you", "Please", "Sorry", "Yes", "No") require
 *    clear movement or tapping over a short time window.
 */

export interface Landmark3D {
  x: number;
  y: number;
  z?: number;
}

export interface HandPose {
  palmSize: number;
  cx: number;
  cy: number;
  thumb: boolean;
  index: boolean;
  middle: boolean;
  ring: boolean;
  pinky: boolean;
  thumbTipY: number;
  thumbMcpY: number;
  /** Normalized distance from thumb tip (4) to nearest of index/middle tips (8, 12). */
  pinchDist: number;
}

export interface GestureResult {
  /** Word emitted on this frame, if a sign just completed. */
  recognized: string | null;
  /** Live pose hint while holding a static word sign (e.g. "I love you" or "Help"), used to suppress A-Z misreads. */
  liveLabel: string | null;
}

const dist = (a: Landmark3D, b: Landmark3D) => Math.hypot(a.x - b.x, a.y - b.y);

function isFingerExtended(lm: Landmark3D[], mcp: number, pip: number, tip: number, palmSize: number): boolean {
  const wrist = lm[0];
  const dWristTip = dist(wrist, lm[tip]);
  const dWristPip = dist(wrist, lm[pip]);
  const dMcpTip = dist(lm[mcp], lm[tip]);
  const dMcpPip = dist(lm[mcp], lm[pip]);
  return dWristTip > dWristPip * 1.12 && dMcpTip > dMcpPip * 1.12 && dMcpTip > palmSize * 0.55;
}

function isFingerCurled(lm: Landmark3D[], mcp: number, pip: number, tip: number, palmSize: number): boolean {
  const dWristTip = dist(lm[0], lm[tip]);
  const dWristPip = dist(lm[0], lm[pip]);
  const dMcpTip = dist(lm[mcp], lm[tip]);
  return dWristTip < dWristPip * 1.08 || dMcpTip < palmSize * 0.72;
}

/** Extracts finger extension and normalized palm metrics from 21 hand landmarks. */
export function analyzeHand(lm: Landmark3D[]): HandPose | null {
  if (lm.length !== 21) return null;
  const palmSize = Math.max(0.02, dist(lm[0], lm[9]));
  const thumbOut =
    dist(lm[4], lm[5]) > palmSize * 0.48 &&
    dist(lm[4], lm[17]) > dist(lm[2], lm[17]) * 1.05;
  const thumbUp =
    lm[4].y < lm[2].y - palmSize * 0.25 &&
    dist(lm[4], lm[0]) > dist(lm[2], lm[0]) * 1.15 &&
    dist(lm[4], lm[6]) > palmSize * 0.3;
  const thumb = thumbOut || thumbUp;
  const index = isFingerExtended(lm, 5, 6, 8, palmSize);
  const middle = isFingerExtended(lm, 9, 10, 12, palmSize);
  const ring = isFingerExtended(lm, 13, 14, 16, palmSize);
  const pinky = isFingerExtended(lm, 17, 18, 20, palmSize);

  const pinchDist = Math.min(dist(lm[4], lm[8]), dist(lm[4], lm[12])) / palmSize;

  return {
    palmSize,
    cx: (lm[0].x + lm[9].x) / 2,
    cy: (lm[0].y + lm[9].y) / 2,
    thumb,
    index,
    middle,
    ring,
    pinky,
    thumbTipY: lm[4].y,
    thumbMcpY: lm[2].y,
    pinchDist,
  };
}

const isFlatOpen = (p: HandPose) => p.index && p.middle && p.ring && p.pinky;
const isFist = (lm: Landmark3D[], p: HandPose) =>
  isFingerCurled(lm, 5, 6, 8, p.palmSize) &&
  isFingerCurled(lm, 9, 10, 12, p.palmSize) &&
  isFingerCurled(lm, 13, 14, 16, p.palmSize) &&
  isFingerCurled(lm, 17, 18, 20, p.palmSize);

const isILY = (lm: Landmark3D[], p: HandPose) =>
  p.thumb &&
  p.index &&
  p.pinky &&
  isFingerCurled(lm, 9, 10, 12, p.palmSize) &&
  isFingerCurled(lm, 13, 14, 16, p.palmSize);

const isThumbsUp = (lm: Landmark3D[], p: HandPose) =>
  p.thumb && isFist(lm, p) && p.thumbTipY < p.thumbMcpY - p.palmSize * 0.15;

function countReversals(values: number[], minDelta: number): number {
  if (values.length < 3) return 0;
  let dir = 0;
  let anchor = values[0];
  let rev = 0;
  for (let i = 1; i < values.length; i++) {
    const diff = values[i] - anchor;
    if (Math.abs(diff) < minDelta) continue;
    const nextDir = diff > 0 ? 1 : -1;
    if (dir !== 0 && nextDir !== dir) rev++;
    dir = nextDir;
    anchor = values[i];
  }
  return rev;
}

interface Sample {
  t: number;
  pose: HandPose;
  flat: boolean;
  fist: boolean;
  noShape: boolean;
}

export class GestureRecognizer {
  private buf: Sample[] = [];
  private ilySince: number | null = null;
  private ilyEmitted = false;
  private helpSince: number | null = null;
  private helpEmitted = false;
  private cooldownUntil: Record<string, number> = {};

  reset() {
    this.buf = [];
    this.ilySince = null;
    this.ilyEmitted = false;
    this.helpSince = null;
    this.helpEmitted = false;
    this.cooldownUntil = {};
  }

  private ready(word: string, now: number) {
    return (this.cooldownUntil[word] ?? 0) <= now;
  }

  private emit(word: string, now: number, cooldownMs = 1400): string {
    this.cooldownUntil[word] = now + cooldownMs;
    this.buf = [];
    return word;
  }

  /** Feed 0, 1, or 2 hands' raw landmarks from the current frame. */
  push(hands: Landmark3D[][], now: number): GestureResult {
    const analyzed = hands
      .map((lm) => ({ lm, pose: analyzeHand(lm) }))
      .filter((x): x is { lm: Landmark3D[]; pose: HandPose } => x.pose !== null);

    if (analyzed.length === 0) {
      this.ilySince = null;
      this.ilyEmitted = false;
      this.helpSince = null;
      this.helpEmitted = false;
      // Expire stale motion samples if hand disappeared for > 700 ms.
      if (this.buf.length && now - this.buf[this.buf.length - 1].t > 700) this.buf = [];
      return { recognized: null, liveLabel: null };
    }

    // 1) Check 2-hand "Help" (flat palm + thumbs-up fist close together).
    if (analyzed.length >= 2) {
      const [a, b] = analyzed;
      const aFlat = isFlatOpen(a.pose);
      const bFlat = isFlatOpen(b.pose);
      const aUp = isThumbsUp(a.lm, a.pose);
      const bUp = isThumbsUp(b.lm, b.pose);
      const maxSize = Math.max(a.pose.palmSize, b.pose.palmSize);
      const close = Math.hypot(a.pose.cx - b.pose.cx, a.pose.cy - b.pose.cy) < maxSize * 2.8;
      if (close && ((aFlat && bUp) || (bFlat && aUp))) {
        this.helpSince ??= now;
        if (!this.helpEmitted && now - this.helpSince >= 450 && this.ready("Help", now)) {
          this.helpEmitted = true;
          return { recognized: this.emit("Help", now, 1600), liveLabel: "Help" };
        }
        return { recognized: null, liveLabel: "Help" };
      }
    }
    this.helpSince = null;
    this.helpEmitted = false;

    // Pick primary hand for 1-hand gestures (if 2 hands, prefer one in ILY or flat/moving; else first).
    const primary = analyzed.find((x) => isILY(x.lm, x.pose)) ?? analyzed[0];
    const { lm, pose } = primary;

    // 2) Check static "I love you" (ILY handshape).
    if (isILY(lm, pose)) {
      this.ilySince ??= now;
      if (!this.ilyEmitted && now - this.ilySince >= 500 && this.ready("I love you", now)) {
        this.ilyEmitted = true;
        return { recognized: this.emit("I love you", now, 1500), liveLabel: "I love you" };
      }
      return { recognized: null, liveLabel: "I love you" };
    }
    this.ilySince = null;
    this.ilyEmitted = false;

    // 3) Buffer recent frames (last 1.3 s) for dynamic word signs.
    const flat = isFlatOpen(pose);
    const fist = isFist(lm, pose);
    const noShape =
      !pose.ring &&
      !pose.pinky &&
      isFingerCurled(lm, 13, 14, 16, pose.palmSize) &&
      isFingerCurled(lm, 17, 18, 20, pose.palmSize);

    this.buf.push({ t: now, pose, flat, fist, noShape });
    this.buf = this.buf.filter((s) => now - s.t <= 1300);

    if (this.buf.length < 7) return { recognized: null, liveLabel: null };

    const spanMs = this.buf[this.buf.length - 1].t - this.buf[0].t;
    if (spanMs < 350) return { recognized: null, liveLabel: null };

    const xs = this.buf.map((s) => s.pose.cx);
    const ys = this.buf.map((s) => s.pose.cy);
    const meanSize = this.buf.reduce((a, s) => a + s.pose.palmSize, 0) / this.buf.length;
    const xRange = Math.max(...xs) - Math.min(...xs);
    const yRange = Math.max(...ys) - Math.min(...ys);
    const netDy = ys[ys.length - 1] - ys[0];
    const xRev = countReversals(xs, meanSize * 0.16);
    const yRev = countReversals(ys, meanSize * 0.16);

    let pathLen = 0;
    for (let i = 1; i < this.buf.length; i++) {
      pathLen += Math.hypot(xs[i] - xs[i - 1], ys[i] - ys[i - 1]);
    }

    const flatRatio = this.buf.filter((s) => s.flat).length / this.buf.length;
    const fistRatio = this.buf.filter((s) => s.fist).length / this.buf.length;
    const noRatio = this.buf.filter((s) => s.noShape).length / this.buf.length;

    // "No": index & middle tapping thumb while ring & pinky stay curled.
    if (noRatio >= 0.7 && xRange < meanSize * 0.6 && yRange < meanSize * 0.6 && this.ready("No", now)) {
      const pinches = this.buf.map((s) => s.pose.pinchDist);
      const minP = Math.min(...pinches);
      const maxP = Math.max(...pinches);
      if (minP < 0.23 && maxP > 0.34 && countReversals(pinches, 0.09) >= 2) {
        return { recognized: this.emit("No", now), liveLabel: "No" };
      }
    }

    // Open-hand dynamic gestures: "Hello", "Thank you", "Please".
    if (flatRatio >= 0.7) {
      // "Hello": horizontal wave/sweep (more horizontal than vertical).
      if (xRange >= meanSize * 0.7 && xRange > yRange * 1.25 && this.ready("Hello", now)) {
        return { recognized: this.emit("Hello", now), liveLabel: "Hello" };
      }
      // "Thank you": flat hand moving downward from chin/upper area.
      if (netDy >= meanSize * 0.6 && yRange > xRange * 1.2 && ys[0] < 0.68 && this.ready("Thank you", now)) {
        return { recognized: this.emit("Thank you", now), liveLabel: "Thank you" };
      }
      // "Please": circular rub on chest (2D motion in both X and Y).
      if (
        xRange >= meanSize * 0.35 &&
        yRange >= meanSize * 0.35 &&
        pathLen >= meanSize * 1.9 &&
        xRev >= 1 &&
        yRev >= 1 &&
        this.ready("Please", now)
      ) {
        return { recognized: this.emit("Please", now), liveLabel: "Please" };
      }
    }

    // Closed-fist dynamic gestures: "Yes", "Sorry".
    if (fistRatio >= 0.7) {
      // "Yes": vertical nod (>= 2 vertical reversals, predominantly vertical).
      if (yRange >= meanSize * 0.32 && yRange > xRange * 1.35 && yRev >= 2 && this.ready("Yes", now)) {
        return { recognized: this.emit("Yes", now), liveLabel: "Yes" };
      }
      // "Sorry": circular fist motion on chest.
      if (
        xRange >= meanSize * 0.32 &&
        yRange >= meanSize * 0.32 &&
        pathLen >= meanSize * 1.8 &&
        xRev >= 1 &&
        yRev >= 1 &&
        this.ready("Sorry", now)
      ) {
        return { recognized: this.emit("Sorry", now), liveLabel: "Sorry" };
      }
    }

    return { recognized: null, liveLabel: null };
  }
}
