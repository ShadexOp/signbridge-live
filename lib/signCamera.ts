/** Helpers shared by every screen that uses the camera for sign recognition. */

// The files recognition needs. If one is missing we say exactly which, instead of failing vaguely.
const REQUIRED_FILES: [url: string, what: string, fix: string][] = [
  ["/models/hand_landmarker.task", "the hand-tracking model (hand_landmarker.task)", "Run `npm run setup:assets` in the project folder, or download it manually (see the README)."],
  ["/mediapipe/wasm/vision_wasm_internal.wasm", "the MediaPipe runtime", "Run `npm run setup:assets` in the project folder."],
  ["/models/asl/model.json", "the ASL letter classifier", "The folder public/models/asl is missing from the project."],
];

/** Returns a human-readable problem, or null when every file is present. */
export async function checkRecognitionAssets(): Promise<string | null> {
  for (const [url, what, fix] of REQUIRED_FILES) {
    const ok = await fetch(url, { method: "HEAD" }).then((r) => r.ok).catch(() => false);
    if (!ok) return `Missing ${what}. ${fix}`;
  }
  return null;
}

/** Turns a camera/model error into advice a person can act on. */
export function describeCameraError(e: unknown): string {
  if (e instanceof DOMException && e.name === "NotAllowedError") return "Camera access is blocked. Allow it in your browser's site settings and try again.";
  if (e instanceof DOMException && e.name === "NotFoundError") return "No camera was found on this device.";
  return `Couldn't start sign recognition: ${e instanceof Error ? e.message : "unknown error"}. Open the browser console (F12) for details.`;
}

const BONES = [[0,1],[1,2],[2,3],[3,4],[0,5],[5,6],[6,7],[7,8],[5,9],[9,10],[10,11],[11,12],[9,13],[13,14],[14,15],[15,16],[13,17],[17,18],[18,19],[19,20],[0,17]];
const HAND_COLORS = ["#22c55e", "#38bdf8"];

type Point2D = { x: number; y: number };

/** Draws tracked hand skeleton(s) over the video. Pass no landmarks to clear it. */
export function drawHand(canvas: HTMLCanvasElement | null, video: HTMLVideoElement | null, landmarks?: Point2D[] | Point2D[][]) {
  if (!canvas || !video) return;
  if (canvas.width !== video.videoWidth) { canvas.width = video.videoWidth; canvas.height = video.videoHeight; }
  const ctx = canvas.getContext("2d");
  if (!ctx) return;
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  if (!landmarks || landmarks.length === 0) return;
  const hands: Point2D[][] = Array.isArray(landmarks[0]) ? (landmarks as Point2D[][]) : [landmarks as Point2D[]];
  hands.forEach((hand, hIdx) => {
    if (hand.length < 21) return;
    const pt = (i: number) => [hand[i].x * canvas.width, hand[i].y * canvas.height] as const;
    ctx.lineWidth = 3;
    ctx.strokeStyle = HAND_COLORS[hIdx % HAND_COLORS.length];
    ctx.fillStyle = "#ffd93d";
    for (const [a, b] of BONES) { ctx.beginPath(); ctx.moveTo(...pt(a)); ctx.lineTo(...pt(b)); ctx.stroke(); }
    for (let i = 0; i < hand.length; i++) { ctx.beginPath(); ctx.arc(...pt(i), 5, 0, Math.PI * 2); ctx.fill(); }
  });
}
