// Run with: npm run test:signs   (teach-the-app signs: matching, segmenting, storage)
import assert from "node:assert/strict";
import { classify, dtw, parseSamples, prepare, prepareTwoHand, serializeSamples, SignSegmenter, TwoHandSegmenter, STEPS, DIM, DIM_TWO_HAND, thresholdFor, type HandFrame, type Template } from "../lib/customSigns";
import { SignWordBuilder } from "../lib/signWordBuilder";

/* Deterministic pseudo-random so failures are reproducible. */
let seed = 7; const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647) - 0.5;

/** A synthetic sign: a hand shape held while the wrist follows a path. `speed` stretches time, `jitter` adds noise. */
function sign(shape: number[], path: (t: number) => [number, number], { frames = 30, jitter = 0.01, ox = 0.5, oy = 0.5 } = {}): HandFrame[] {
  return Array.from({ length: frames }, (_, i) => {
    const t = i / (frames - 1); const [px, py] = path(t);
    return { shape: shape.map((v) => v + rnd() * jitter * 2), x: ox + px + rnd() * jitter * 0.2, y: oy + py + rnd() * jitter * 0.2, size: 0.18 };
  });
}
const shapeA = Array.from({ length: 63 }, (_, i) => Math.sin(i * 0.7) * 0.6);     // e.g. a flat hand
const shapeB = Array.from({ length: 63 }, (_, i) => Math.cos(i * 0.5) * 0.6);     // e.g. a fist
const circle = (t: number): [number, number] => [0.08 * Math.cos(t * 2 * Math.PI), 0.08 * Math.sin(t * 2 * Math.PI)];
const sweep = (t: number): [number, number] => [(t - 0.5) * 0.4, 0];
const tapDown = (t: number): [number, number] => [0, 0.1 * Math.sin(t * Math.PI)];
const make = (word: string, shape: number[], path: (t: number) => [number, number], n: number, opts = {}): Template => ({ word, samples: Array.from({ length: n }, (_, i) => prepare(sign(shape, path, { frames: 26 + i * 3, ...opts }))!) });

const templates = [make("thank you", shapeA, tapDown, 3), make("sorry", shapeB, circle, 3), make("hello", shapeA, sweep, 3)];

{ // prepare
  const s = prepare(sign(shapeA, circle))!; assert.equal(s.length, STEPS); assert.equal(s[0].length, DIM);
  assert.equal(prepare(sign(shapeA, circle, { frames: 4 })), null, "too few frames: rejected");
  const moved = prepare(sign(shapeA, circle, { ox: 0.2, oy: 0.8 }))!, home = prepare(sign(shapeA, circle))!;
  assert.ok(dtw(moved, home) < 0.2, "where in the picture you sign doesn't matter");
}
{ // recognises each word, even at a different speed and with noise
  for (const [word, shape, path] of [["thank you", shapeA, tapDown], ["sorry", shapeB, circle], ["hello", shapeA, sweep]] as const) {
    const live = prepare(sign(shape, path, { frames: 21, jitter: 0.03, ox: 0.3, oy: 0.6 }))!;
    const m = classify(templates, live); assert.equal(m?.word, word, `should recognise "${word}", got ${m?.word}`);
  }
}
{ // the same movement with a different hand shape is a different sign
  const live = prepare(sign(shapeB, tapDown))!; const m = classify(templates, live);
  assert.ok(!m || m.word !== "thank you", "same movement, different handshape must not match 'thank you'");
}
{ // movement that matches nothing is rejected rather than guessed
  const zig = (t: number): [number, number] => [0.15 * Math.sin(t * 12), 0.15 * Math.cos(t * 7)];
  const other = Array.from({ length: 63 }, (_, i) => Math.sin(i * 2.1) * 0.9);
  assert.equal(classify(templates, prepare(sign(other, zig))!), null, "unknown movement: no match");
  assert.equal(classify([], prepare(sign(shapeA, circle))!), null, "no signs taught: no match");
}
{ // threshold adapts to how consistent the person is
  const steady = thresholdFor(make("x", shapeA, circle, 3, { jitter: 0.005 }).samples), shaky = thresholdFor(make("y", shapeA, circle, 3, { jitter: 0.12 }).samples);
  assert.ok(shaky > steady, `shakier signer gets a looser threshold (${shaky.toFixed(2)} > ${steady.toFixed(2)})`);
  assert.ok(steady >= 0.3 && shaky <= 0.9, "thresholds stay in bounds");
}
{ // segmenter
  const seg = new SignSegmenter(); const frames = sign(shapeA, circle, { frames: 20 });
  let out: HandFrame[] | null = null; let t = 0;
  for (const f of frames) { assert.equal(seg.push(f, t += 66), null); }
  for (let i = 0; i < 8; i++) { const r = seg.push(null, t += 66); if (r) out = r; } // 8 x 66 ms is longer than the 380 ms gap
  assert.equal(out?.length, 20, "a sign ends when the hand has been gone a moment");
  const seg2 = new SignSegmenter(); seg2.push(frames[0], 0); seg2.push(frames[1], 66);
  assert.equal(seg2.push(null, 1000), null, "a two-frame blip is ignored"); assert.equal(seg2.recording, false);
  const seg3 = new SignSegmenter(); let cut = 0; for (let i = 0; i < 250; i++) if (seg3.push(frames[i % 20], i * 66)) cut++;
  assert.ok(cut >= 2, "a hand left in view is cut into pieces instead of growing forever");
}
{ // storage round trip + validation
  const json = serializeSamples(templates[0].samples); assert.ok(json.length < 100_000, `compact (${json.length} bytes)`);
  const back = parseSamples(json)!; assert.equal(back.length, 3); assert.ok(dtw(back[0], templates[0].samples[0]) < 0.01);
  for (const bad of ["not json", "[]", "[[1,2,3]]", JSON.stringify([Array(STEPS).fill(Array(DIM).fill(NaN))]), JSON.stringify([Array(STEPS).fill(Array(DIM).fill(999))]), JSON.stringify(Array(20).fill(templates[0].samples[0])), "x".repeat(500_000)])
    assert.equal(parseSamples(bad), null, `rejects ${bad.slice(0, 20)}`);
}
{ // a taught word slots into the sentence being fingerspelled
  const b = new SignWordBuilder(); b.push({ label: "H", confidence: 0.9 }, 0); for (let t = 66; t <= 900; t += 66) b.push({ label: "H", confidence: 0.9 }, t);
  const ev = b.insertWord("thank you");
  assert.deepEqual(ev.map((e) => e.type), ["word", "word"], "pending letters are closed, then the taught word is added");
  assert.equal(b.text, "H thank you");
  b.insertWord("sorry"); assert.equal(b.text, "H thank you sorry");
  assert.deepEqual(b.flush().map((e) => e.type), ["sentence"]);
}
{ // 2-hand custom signs round trip + matching
  const left = sign(shapeA, circle, { frames: 20, ox: 0.3 });
  const right = sign(shapeB, sweep, { frames: 20, ox: 0.7 });
  const pairs = left.map((l, i) => [l, right[i]]);
  const twoSeq = prepareTwoHand(pairs)!;
  assert.equal(twoSeq.length, STEPS);
  assert.equal(twoSeq[0].length, DIM_TWO_HAND);
  const twoTpl: Template = { word: "both hands", samples: [twoSeq, prepareTwoHand(pairs)!] };
  assert.equal(classify([...templates, twoTpl], twoSeq)?.word, "both hands");
  assert.ok(parseSamples(serializeSamples(twoTpl.samples)));
  const seg2 = new TwoHandSegmenter();
  for (let i = 0; i < 10; i++) seg2.push(pairs[i], i * 66);
  assert.equal(seg2.push([], 1500)?.length, 10);
}
console.log("teach-the-app signs: all tests passed");
