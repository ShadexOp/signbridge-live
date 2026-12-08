/**
 * Turns a noisy stream of per-frame letter predictions into letters, words and sentences.
 * Pure logic with no browser or React dependencies, so it is unit-tested in Node (npm run test:sign).
 *
 * Fingerspelling convention used here:
 *   hold a letter ~0.7 s            -> letter added
 *   same letter twice (e.g. "LL")   -> drop the hand briefly (or switch letters) between them
 *   lower the hand for ~1.2 s       -> word finished
 *   lower the hand for ~3.5 s       -> sentence finished and sent to the class
 */
export interface Observation { label: string; confidence: number }

export type BuilderEvent =
  | { type: "letter"; letter: string }
  | { type: "word"; word: string }
  | { type: "sentence"; text: string };

export interface BuilderConfig {
  confidenceMin: number; // ignore predictions below this
  windowSize: number;    // frames considered for majority vote
  holdMs: number;        // a stable letter must persist this long to be accepted
  repeatGapMs: number;   // no-sign gap needed before the same letter can repeat
  wordGapMs: number;
  sentenceGapMs: number;
}

export const DEFAULT_CONFIG: BuilderConfig = {
  confidenceMin: 0.6,
  windowSize: 6,
  holdMs: 700,
  repeatGapMs: 250,
  wordGapMs: 1200,
  sentenceGapMs: 3500,
};

export class SignWordBuilder {
  private cfg: BuilderConfig;
  private window: string[] = [];
  private candidate: string | null = null;
  private candidateSince = 0;
  private lastAccepted: string | null = null;
  private released = true;
  private lastSignAt: number | null = null;
  private word = "";
  private words: string[] = [];

  constructor(cfg: Partial<BuilderConfig> = {}) {
    this.cfg = { ...DEFAULT_CONFIG, ...cfg };
  }

  /** Feed one frame. Pass null when no hand is visible. Returns any events produced. */
  push(obs: Observation | null, now: number): BuilderEvent[] {
    const events: BuilderEvent[] = [];
    const usable = obs && obs.confidence >= this.cfg.confidenceMin ? obs : null;

    if (!usable) {
      this.window = [];
      this.candidate = null;
      if (this.lastSignAt !== null) {
        const gap = now - this.lastSignAt;
        if (gap >= this.cfg.repeatGapMs) this.released = true;
        if (gap >= this.cfg.wordGapMs) this.finishWord(events);
        if (gap >= this.cfg.sentenceGapMs) this.finishSentence(events);
      }
      return events;
    }

    this.lastSignAt = now;
    this.window.push(usable.label);
    if (this.window.length > this.cfg.windowSize) this.window.shift();

    const stable = this.majority();
    if (stable !== this.candidate) {
      this.candidate = stable;
      this.candidateSince = now;
    }
    if (stable && now - this.candidateSince >= this.cfg.holdMs && (stable !== this.lastAccepted || this.released)) {
      this.word += stable;
      this.lastAccepted = stable;
      this.released = false;
      events.push({ type: "letter", letter: stable });
    }
    return events;
  }

  /** Letter currently being held but not yet accepted, for UI feedback. */
  get pending(): string | null {
    return this.candidate;
  }

  /** Text so far: finished words plus the word in progress. */
  get text(): string {
    return [...this.words, ...(this.word ? [this.word] : [])].join(" ");
  }

  /** Adds a whole taught word (see lib/customSigns.ts) to the sentence, first closing any letters being spelled. */
  insertWord(word: string, now = 0): BuilderEvent[] {
    const events: BuilderEvent[] = [];
    this.finishWord(events);
    this.window = [];
    this.candidate = null;
    this.words.push(word);
    events.push({ type: "word", word });
    this.lastSignAt = now; // restarts the sentence timer, so the sentence is sent after a pause
    return events;
  }

  backspace() {
    if (this.word) this.word = this.word.slice(0, -1);
    else if (this.words.length) this.word = this.words.pop()!.slice(0, -1);
    this.lastAccepted = null;
  }

  /** Manual controls for when auto-detection isn't what the signer wants. */
  space(): BuilderEvent[] {
    const e: BuilderEvent[] = [];
    this.finishWord(e);
    return e;
  }
  flush(): BuilderEvent[] {
    const e: BuilderEvent[] = [];
    this.finishWord(e);
    this.finishSentence(e);
    return e;
  }
  reset() {
    this.window = []; this.candidate = null; this.lastAccepted = null; this.released = true;
    this.lastSignAt = null; this.word = ""; this.words = [];
  }

  private majority(): string | null {
    if (this.window.length === 0) return null;
    const counts = new Map<string, number>();
    for (const l of this.window) counts.set(l, (counts.get(l) ?? 0) + 1);
    const [label, votes] = [...counts.entries()].sort((a, b) => b[1] - a[1])[0];
    return votes >= Math.max(2, Math.floor(this.window.length / 2) + 1) ? label : null;
  }
  private finishWord(events: BuilderEvent[]) {
    if (!this.word) return;
    this.words.push(this.word);
    events.push({ type: "word", word: this.word });
    this.word = "";
    this.lastAccepted = null;
  }
  private finishSentence(events: BuilderEvent[]) {
    this.finishWord(events);
    if (!this.words.length) return;
    events.push({ type: "sentence", text: this.words.join(" ") });
    this.words = [];
  }
}
