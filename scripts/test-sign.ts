// Run with: npm run test:sign
// 1) unit tests for the letter -> word -> sentence logic
// 2) loads the real ASL model in Node and checks it produces valid probabilities
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import * as tf from "@tensorflow/tfjs";
import { SignWordBuilder, type BuilderEvent } from "../lib/signWordBuilder";
import { GestureRecognizer, type Landmark3D } from "../lib/gestureRecognizer";
import { normalizeLandmarks, registerNormalizationLayer } from "../lib/signClassifier";
import { HoldDetector, loadProgress } from "../lib/practice";
import { buildSequence, cleanText, MAX_LENGTH } from "../lib/fingerspell";
import { MOTION_TRACES, letterImage, PRACTICE_LETTERS } from "../lib/aslData";
import { existsSync } from "node:fs";

// ---------- word builder ----------
function run(builder: SignWordBuilder, script: [letter: string | null, fromMs: number, toMs: number][]) {
  const events: BuilderEvent[] = [];
  for (const [letter, from, to] of script)
    for (let t = from; t < to; t += 66) events.push(...builder.push(letter ? { label: letter, confidence: 0.95 } : null, t));
  return events;
}

{ // spells "HI", pauses, then a sentence is emitted
  const b = new SignWordBuilder();
  const ev = run(b, [["H", 0, 1000], ["I", 1000, 2000], [null, 2000, 4200], [null, 4200, 6000]]);
  assert.deepEqual(ev.filter((e) => e.type === "letter").map((e) => (e as any).letter), ["H", "I"]);
  assert.deepEqual(ev.filter((e) => e.type === "word"), [{ type: "word", word: "HI" }]);
  assert.deepEqual(ev.filter((e) => e.type === "sentence"), [{ type: "sentence", text: "HI" }]);
}
{ // a transition flicker must not create letters
  const b = new SignWordBuilder();
  const ev = run(b, [["A", 0, 300], ["B", 300, 400], ["C", 400, 500], ["A", 500, 600]]);
  assert.equal(ev.filter((e) => e.type === "letter").length, 0);
}
{ // double letters need a gap; a held letter must not repeat
  const b = new SignWordBuilder();
  const held = run(b, [["L", 0, 3000]]);
  assert.equal(held.filter((e) => e.type === "letter").length, 1, "held letter appears once");
  const b2 = new SignWordBuilder();
  const ll = run(b2, [["L", 0, 1000], [null, 1000, 1400], ["L", 1400, 2500], [null, 2500, 4000]]);
  assert.equal((ll.find((e) => e.type === "word") as any).word, "LL");
}
{ // low confidence is ignored
  const b = new SignWordBuilder();
  const ev: BuilderEvent[] = [];
  for (let t = 0; t < 2000; t += 66) ev.push(...b.push({ label: "Q", confidence: 0.3 }, t));
  assert.equal(ev.length, 0);
}
{ // backspace + manual flush
  const b = new SignWordBuilder();
  run(b, [["O", 0, 900], [null, 900, 1000], ["K", 1000, 2000]]);
  assert.equal(b.text, "OK");
  b.backspace();
  assert.equal(b.text, "O");
  assert.deepEqual(b.flush().map((e) => e.type), ["word", "sentence"]);
}
console.log("word builder: all tests passed");

// ---------- practice coach ----------
{
  const feed = (d: InstanceType<typeof HoldDetector>, label: string | null, from: number, to: number, conf = 0.9) => {
    let p = 0;
    for (let t = from; t < to; t += 66) p = d.update(label ? { label, confidence: conf } : null, t);
    return p;
  };
  assert.equal(feed(new HoldDetector("A"), "A", 0, 1200), 1, "holding the right letter completes");
  assert.equal(feed(new HoldDetector("A"), "B", 0, 1200), 0, "wrong letter never progresses");
  assert.equal(feed(new HoldDetector("A"), "A", 0, 1200, 0.5), 0, "low confidence never progresses");
  const d = new HoldDetector("A");
  feed(d, "A", 0, 500);
  assert.ok(feed(d, "A", 500, 560) > 0.4, "short flicker is forgiven");
  feed(d, null, 600, 1000); // hand gone for longer than the grace period
  assert.equal(feed(d, "A", 1000, 1066) < 0.2, true, "progress restarts after losing the hand");
  assert.deepEqual(loadProgress(), { letters: [], words: [] }, "no storage -> empty progress, no crash");
  console.log("practice coach: all tests passed");
}

// ---------- fingerspelling player ----------
{
  const kinds = (t: string) => buildSequence(t, 1000).map((x) => (x.kind === "letter" ? x.letter : x.kind));
  assert.deepEqual(kinds("hello"), ["H", "E", "L", "gap", "L", "O"], "double letters get a gap");
  assert.deepEqual(kinds("a b"), ["A", "space", "B"]);
  assert.equal(cleanText("  he11o,   World! "), "HEO WORLD", "digits and punctuation dropped, spaces collapsed");
  assert.deepEqual(buildSequence("", 1000), []);
  assert.equal(cleanText("A".repeat(100)).length, MAX_LENGTH, "length is capped");
  const jz = buildSequence("AJ", 1000);
  assert.ok(jz[1].ms > jz[0].ms, "J lasts longer because the hand moves");
  assert.ok(buildSequence("zz", 1000).some((x) => x.kind === "gap"), "ZZ also gets a gap");
  // every letter the player or guide can show has both drawings on disk
  for (const l of "ABCDEFGHIJKLMNOPQRSTUVWXYZ") {
    for (const dark of [false, true]) assert.ok(existsSync("public" + letterImage(l, dark)), `missing drawing ${letterImage(l, dark)}`);
  }
  assert.ok(Object.keys(MOTION_TRACES).every((k) => !PRACTICE_LETTERS.includes(k)), "motion letters are not camera-checked");
  console.log("fingerspelling player + drawings: all tests passed");
}

// ---------- word gesture recognizer (1-hand and 2-hand) ----------
{
  function makeHand(opts: {
    cx?: number; cy?: number; size?: number;
    thumb?: boolean; index?: boolean; middle?: boolean; ring?: boolean; pinky?: boolean;
    pinch?: number; thumbUp?: boolean;
  }): Landmark3D[] {
    const cx = opts.cx ?? 0.5, cy = opts.cy ?? 0.5, s = opts.size ?? 0.16;
    const lm: Landmark3D[] = Array.from({ length: 21 }, () => ({ x: cx, y: cy, z: 0 }));
    lm[0] = { x: cx, y: cy + s * 0.5, z: 0 };
    lm[9] = { x: cx, y: cy - s * 0.5, z: 0 }; // wrist-to-middle-mcp = s

    // Thumb: 1..4
    lm[2] = { x: cx - s * 0.3, y: cy + s * 0.15, z: 0 };
    lm[5] = { x: cx - s * 0.25, y: cy - s * 0.4, z: 0 };
    lm[17] = { x: cx + s * 0.28, y: cy - s * 0.35, z: 0 };
    if (opts.thumbUp) {
      lm[4] = { x: cx - s * 0.45, y: cy - s * 0.85, z: 0 };
    } else if (opts.thumb) {
      lm[4] = { x: cx - s * 0.9, y: cy - s * 0.2, z: 0 };
    } else {
      lm[4] = { x: cx - s * 0.1, y: cy - s * 0.2, z: 0 };
    }

    const setFinger = (mcp: number, pip: number, dip: number, tip: number, xOff: number, up: boolean) => {
      lm[mcp] = { x: cx + xOff, y: cy - s * 0.4, z: 0 };
      if (up) {
        lm[pip] = { x: cx + xOff, y: cy - s * 0.75, z: 0 };
        lm[dip] = { x: cx + xOff, y: cy - s * 0.95, z: 0 };
        lm[tip] = { x: cx + xOff, y: cy - s * 1.15, z: 0 };
      } else {
        lm[pip] = { x: cx + xOff, y: cy - s * 0.5, z: 0 };
        lm[dip] = { x: cx + xOff, y: cy - s * 0.2, z: 0 };
        lm[tip] = { x: cx + xOff, y: cy + s * 0.05, z: 0 };
      }
    };
    setFinger(5, 6, 7, 8, -s * 0.25, !!opts.index);
    setFinger(9, 10, 11, 12, 0, !!opts.middle);
    setFinger(13, 14, 15, 16, s * 0.2, !!opts.ring);
    setFinger(17, 18, 19, 20, s * 0.38, !!opts.pinky);

    if (opts.pinch !== undefined) {
      lm[4] = { x: cx - s * 0.2, y: cy - s * 0.5, z: 0 };
      lm[8] = { x: lm[4].x + opts.pinch * s, y: lm[4].y, z: 0 };
      lm[12] = { x: lm[4].x + opts.pinch * s, y: lm[4].y + 0.01, z: 0 };
    }
    return lm;
  }

  // Static "I love you"
  const gr1 = new GestureRecognizer();
  let got: string | null = null;
  for (let t = 0; t <= 700; t += 66) {
    const r = gr1.push([makeHand({ thumb: true, index: true, pinky: true })], t);
    assert.equal(r.liveLabel, "I love you");
    if (r.recognized) got = r.recognized;
  }
  assert.equal(got, "I love you", "ILY static handshape detected");

  // Static "B" (4 fingers flat, still) must NOT trigger Hello/Thank you/Please
  const grStaticB = new GestureRecognizer();
  for (let t = 0; t <= 1200; t += 66) {
    const r = grStaticB.push([makeHand({ index: true, middle: true, ring: true, pinky: true })], t);
    assert.equal(r.recognized, null, "static B should not trigger word gesture");
  }

  // 2-hand "Help"
  const grHelp = new GestureRecognizer();
  let helpWord: string | null = null;
  for (let t = 0; t <= 700; t += 66) {
    const palm = makeHand({ cx: 0.5, cy: 0.6, index: true, middle: true, ring: true, pinky: true });
    const fistUp = makeHand({ cx: 0.52, cy: 0.45, thumb: true, thumbUp: true });
    const r = grHelp.push([palm, fistUp], t);
    if (r.recognized) helpWord = r.recognized;
  }
  assert.equal(helpWord, "Help", "2-hand Help detected");

  // Dynamic "Hello" (flat hand waving horizontally)
  const grHello = new GestureRecognizer();
  let helloWord: string | null = null;
  for (let i = 0; i < 14; i++) {
    const t = i * 66;
    const x = 0.4 + 0.14 * Math.sin((i / 13) * Math.PI * 1.5);
    const r = grHello.push([makeHand({ cx: x, cy: 0.35, index: true, middle: true, ring: true, pinky: true })], t);
    if (r.recognized) { helloWord = r.recognized; break; }
  }
  assert.equal(helloWord, "Hello", "Hello wave detected");

  // Dynamic "Yes" (fist nodding up and down)
  const grYes = new GestureRecognizer();
  let yesWord: string | null = null;
  for (let i = 0; i < 16; i++) {
    const t = i * 66;
    const y = 0.5 + 0.08 * Math.sin((i / 15) * Math.PI * 3);
    const r = grYes.push([makeHand({ cx: 0.5, cy: y })], t);
    if (r.recognized) { yesWord = r.recognized; break; }
  }
  assert.equal(yesWord, "Yes", "Yes nod detected");

  // Dynamic "No" (pinch tap)
  const grNo = new GestureRecognizer();
  let noWord: string | null = null;
  for (let i = 0; i < 14; i++) {
    const t = i * 66;
    const pinch = i % 6 < 3 ? 0.45 : 0.12;
    const r = grNo.push([makeHand({ cx: 0.5, cy: 0.5, pinch })], t);
    if (r.recognized) { noWord = r.recognized; break; }
  }
  assert.equal(noWord, "No", "No tap detected");

  // 2-hand "Stop"
  const grStop = new GestureRecognizer();
  let stopWord: string | null = null;
  for (let i = 0; i < 10; i++) {
    const t = i * 66;
    const steady = makeHand({ cx: 0.4, cy: 0.65, index: true, middle: true, ring: true, pinky: true });
    const chop = makeHand({ cx: 0.55, cy: 0.4 + i * 0.02, index: true, middle: true, ring: true, pinky: true });
    const r = grStop.push([steady, chop], t);
    if (r.recognized) { stopWord = r.recognized; break; }
  }
  assert.equal(stopWord, "Stop", "2-hand Stop detected");

  // 2-hand "All done"
  const grDone = new GestureRecognizer();
  let doneWord: string | null = null;
  for (let i = 0; i < 10; i++) {
    const t = i * 66;
    const left = makeHand({ cx: 0.45 - i * 0.02, cy: 0.55, index: true, middle: true, ring: true, pinky: true });
    const right = makeHand({ cx: 0.55 + i * 0.02, cy: 0.55, index: true, middle: true, ring: true, pinky: true });
    const r = grDone.push([left, right], t);
    if (r.recognized) { doneWord = r.recognized; break; }
  }
  assert.equal(doneWord, "All done", "2-hand All done detected");

  // 2-hand "More"
  const grMore = new GestureRecognizer();
  let moreWord: string | null = null;
  for (let i = 0; i < 14; i++) {
    const t = i * 66;
    const gap = i % 6 < 3 ? 0.06 : 0.16;
    const left = makeHand({ cx: 0.5 - gap, cy: 0.55, pinch: 0.15 });
    const right = makeHand({ cx: 0.5 + gap, cy: 0.55, pinch: 0.15 });
    const r = grMore.push([left, right], t);
    if (r.recognized) { moreWord = r.recognized; break; }
  }
  assert.equal(moreWord, "More", "2-hand More detected");

  // 1-hand "Understand" (high near forehead) + non-false-positive on chest-level A->D
  const grUnd = new GestureRecognizer();
  let undWord: string | null = null;
  for (let i = 0; i < 12; i++) {
    const t = i * 66;
    const r = grUnd.push([makeHand({ cx: 0.5, cy: 0.35, index: i >= 6 })], t);
    if (r.recognized) { undWord = r.recognized; break; }
  }
  assert.equal(undWord, "Understand", "Understand flick detected");

  const grNoFalseUnd = new GestureRecognizer();
  for (let i = 0; i < 12; i++) {
    const r = grNoFalseUnd.push([makeHand({ cx: 0.5, cy: 0.65, index: i >= 6 })], i * 66);
    assert.equal(r.recognized, null, "chest-level A->D fingerspelling must not trigger Understand");
  }

  // 1-hand "Water" (tapping near chin) + non-false-positive on stationary W
  const grWater = new GestureRecognizer();
  let waterWord: string | null = null;
  for (let i = 0; i < 16; i++) {
    const t = i * 66;
    const y = 0.4 + 0.05 * Math.sin((i / 15) * Math.PI * 3.5);
    const r = grWater.push([makeHand({ cx: 0.5, cy: y, index: true, middle: true, ring: true })], t);
    if (r.recognized) { waterWord = r.recognized; break; }
  }
  assert.equal(waterWord, "Water", "Water W-tap detected");

  const grStaticW = new GestureRecognizer();
  for (let i = 0; i < 14; i++) {
    const r = grStaticW.push([makeHand({ cx: 0.5, cy: 0.4, index: true, middle: true, ring: true })], i * 66);
    assert.equal(r.recognized, null, "stationary W must not trigger Water");
  }

  console.log("word gestures (1-hand & 2-hand): all tests passed");
}

// ---------- normalisation ----------
{
  const lm = Array.from({ length: 21 }, (_, i) => ({ x: 0.5 + i * 0.01, y: 0.5 - i * 0.02, z: 0.001 * i }));
  const f = normalizeLandmarks(lm)!;
  assert.equal(f.length, 63);
  assert.deepEqual(f.slice(0, 3), [0, 0, 0], "wrist is the origin");
  const maxXY = Math.max(...Array.from({ length: 21 }, (_, i) => Math.hypot(f[i * 3], f[i * 3 + 1])));
  assert.ok(Math.abs(maxXY - 1) < 1e-6, "max XY radius is 1");
  assert.equal(normalizeLandmarks(lm.slice(0, 20)), null);
  console.log("landmark normalisation: passed");
}

// ---------- real model ----------
async function testModel() {
  const dir = join(process.cwd(), "public/models/asl");
  const modelJson = JSON.parse(readFileSync(join(dir, "model.json"), "utf8"));
  const weightData = readFileSync(join(dir, "group1-shard1of1.bin"));
  registerNormalizationLayer(tf);
  const model = await tf.loadLayersModel(
    tf.io.fromMemory({
      modelTopology: modelJson.modelTopology,
      weightSpecs: modelJson.weightsManifest[0].weights,
      weightData: weightData.buffer.slice(weightData.byteOffset, weightData.byteOffset + weightData.byteLength),
    }),
  );
  const labels: string[] = JSON.parse(readFileSync(join(dir, "labels.json"), "utf8"));
  assert.deepEqual(model.inputs[0].shape, [null, 63]);
  assert.equal(labels.length, 26);

  // Realistic inputs: random hands run through the same normalisation used at runtime. After that the
  // wrist is exactly (0,0,0). Its stored variance is also 0, which produced NaN until the normaliser
  // floored its divisor (regression test for that bug).
  const rows = Array.from({ length: 4 }, () => {
    const lm = Array.from({ length: 21 }, (_, i) => ({
      x: 0.5 + i * 0.01 + Math.random() * 0.05,
      y: 0.5 - i * 0.02 + Math.random() * 0.05,
      z: Math.random() * 0.05,
    }));
    return normalizeLandmarks(lm)!;
  });
  rows.forEach((r) => assert.deepEqual(r.slice(0, 3), [0, 0, 0]));

  const out = model.predict(tf.tensor2d(rows, [4, 63])) as tf.Tensor;
  assert.deepEqual(out.shape, [4, 26]);
  const values = await out.data();
  assert.ok(values.every(Number.isFinite), "no NaN or Infinity in the output");
  const sums = await tf.sum(out, 1).data();
  for (const s of sums) assert.ok(Math.abs(s - 1) < 1e-4, `softmax rows sum to 1 (got ${s})`);

  const a = await (model.predict(tf.tensor2d([rows[0]])) as tf.Tensor).data();
  const b = await (model.predict(tf.tensor2d([rows[1]])) as tf.Tensor).data();
  assert.ok(a.some((v, i) => Math.abs(v - b[i]) > 1e-3), "different hands give different outputs");
  console.log("ASL model: loads, outputs 26 valid probabilities for zero-wrist inputs");
}

testModel().catch((e) => { console.error(e); process.exit(1); });
