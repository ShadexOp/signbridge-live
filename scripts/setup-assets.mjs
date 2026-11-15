// Prepares the browser-side assets for sign recognition. Runs automatically after `npm install`.
//   1. Copies the MediaPipe WASM runtime from node_modules into public/ (self-hosted, no CDN at runtime).
//   2. Downloads Google's hand_landmarker.task (~7.5 MB, Apache 2.0) into public/models/.
// Failures only warn, so an offline `npm install` still succeeds; re-run `npm run setup:assets` later.
import { cpSync, existsSync, mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";

const root = process.cwd();
const wasmSrc = join(root, "node_modules/@mediapipe/tasks-vision/wasm");
const wasmDest = join(root, "public/mediapipe/wasm");
const taskDest = join(root, "public/models/hand_landmarker.task");
const TASK_URL =
  "https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task";

if (existsSync(wasmSrc)) {
  mkdirSync(dirname(wasmDest), { recursive: true });
  cpSync(wasmSrc, wasmDest, { recursive: true });
  console.log("[assets] MediaPipe WASM copied to public/mediapipe/wasm");
} else {
  console.warn("[assets] @mediapipe/tasks-vision not installed yet; skipping WASM copy.");
}

if (existsSync(taskDest)) {
  console.log("[assets] hand_landmarker.task already present");
} else {
  try {
    const res = await fetch(TASK_URL);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    writeFileSync(taskDest, Buffer.from(await res.arrayBuffer()));
    console.log("[assets] Downloaded hand_landmarker.task");
  } catch (e) {
    console.warn(`[assets] Could not download hand_landmarker.task (${e.message}).`);
    console.warn(`         Download it manually from:\n         ${TASK_URL}\n         and save it as public/models/hand_landmarker.task`);
  }
}
