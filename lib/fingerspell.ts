/**
 * Turns a word or phrase into the timed sequence of handshapes a fingerspelling player shows.
 * Pure logic with no React, so it is unit-tested (npm run test:sign).
 *
 * Real fingerspelling conventions are respected: a double letter ("LL") gets a small pause between
 * the two so they read as two letters, J and Z are given longer because the hand moves, and a space
 * between words gets a longer rest.
 */
export type Step =
  | { kind: "letter"; letter: string; ms: number; charIndex: number }
  | { kind: "gap"; ms: number; charIndex: number }
  | { kind: "space"; ms: number; charIndex: number };

export const SPEEDS = { slow: 1400, normal: 900, fast: 550 } as const;
export type Speed = keyof typeof SPEEDS;

export const MAX_LENGTH = 30;

/** Upper-case, keep A–Z and single spaces, trim, and limit the length. */
export function cleanText(raw: string): string {
  return raw.toUpperCase().replace(/[^A-Z ]/g, "").replace(/\s+/g, " ").trim().slice(0, MAX_LENGTH);
}

export function buildSequence(raw: string, baseMs: number): Step[] {
  const text = cleanText(raw);
  const steps: Step[] = [];
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (ch === " ") {
      steps.push({ kind: "space", ms: Math.round(baseMs * 0.8), charIndex: i });
      continue;
    }
    if (i > 0 && text[i - 1] === ch) steps.push({ kind: "gap", ms: 220, charIndex: i }); // double letter
    const moving = ch === "J" || ch === "Z";
    steps.push({ kind: "letter", letter: ch, ms: Math.round(baseMs * (moving ? 1.9 : 1)), charIndex: i });
  }
  return steps;
}
