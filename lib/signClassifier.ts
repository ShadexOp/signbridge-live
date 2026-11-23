/**
 * Browser-side ASL fingerspelling recognition.
 *
 *   webcam frame -> MediaPipe HandLandmarker (21 3D landmarks)
 *                -> wrist-centred, scale-normalised 63-value vector
 *                -> TF.js MLP -> probabilities for A-Z
 *
 * Classifier weights: github.com/017Mehul/asl-sign-language-recognition-ai (MIT), served from
 * /models/asl. Hand tracking: Google MediaPipe (Apache 2.0). All inference runs on the user's
 * device; no video leaves the browser.
 *
 * Only static letters work. J and Z involve motion and are unreliable.
 */
import type * as TF from "@tensorflow/tfjs";
import type { HandLandmarker, NormalizedLandmark } from "@mediapipe/tasks-vision";
import type { HandFrame } from "@/lib/customSigns";

export interface SignFrame {
  handPresent: boolean;
  handCount: number;
  label?: string;
  confidence?: number;
  /** The primary hand's 21 landmarks (0..1 image coordinates), for drawing feedback over the video. */
  landmarks?: { x: number; y: number }[];
  /** All detected hands' 21 landmarks (up to 2 hands). */
  allLandmarks?: { x: number; y: number }[][];
  /** Primary hand shape and position, for recognising taught whole-word signs (lib/customSigns.ts). */
  hand?: HandFrame;
  /** All detected hands' shapes and positions (up to 2 hands). */
  hands?: HandFrame[];
  /** Raw 21-point 3D landmarks for all detected hands, for multi-hand and word gesture recognition. */
  rawHands?: { x: number; y: number; z: number }[][];
}

const MODEL_URL = "/models/asl/model.json";
const LABELS_URL = "/models/asl/labels.json";
const WASM_URL = "/mediapipe/wasm";
const HAND_TASK_URL = "/models/hand_landmarker.task";

/**
 * Wrist-centre the landmarks and divide by the largest XY distance from the wrist.
 * Must match the training pipeline (utils/feature_extraction.py in the model's repo) exactly.
 */
export function normalizeLandmarks(lm: { x: number; y: number; z: number }[]): number[] | null {
  if (lm.length !== 21) return null;
  const w = lm[0];
  const c = lm.map((p) => [p.x - w.x, p.y - w.y, p.z - w.z]);
  let scale = Math.max(...c.map((p) => Math.hypot(p[0], p[1])));
  if (scale < 1e-6) scale = Math.max(...c.map((p) => Math.hypot(p[0], p[1], p[2])));
  if (scale < 1e-6) return new Array(63).fill(0);
  return c.flatMap((p) => p.map((v) => v / scale));
}

let layerRegistered = false;

/**
 * The model was exported from Keras with a `Normalization` layer that TF.js doesn't implement.
 * This registers an equivalent: (x - mean) / max(sqrt(variance), eps), reading the saved weights.
 */
export function registerNormalizationLayer(tf: typeof TF) {
  if (layerRegistered) return;
  class FeatureNormalizer extends tf.layers.Layer {
    static className = "Normalization";
    private mean!: TF.LayerVariable;
    private variance!: TF.LayerVariable;
    build(inputShape: TF.Shape | TF.Shape[]) {
      const shape = (Array.isArray(inputShape[0]) ? inputShape[0] : inputShape) as number[];
      const n = shape[shape.length - 1];
      this.mean = this.addWeight("mean", [n], "float32", tf.initializers.zeros());
      this.variance = this.addWeight("variance", [n], "float32", tf.initializers.ones());
      this.addWeight("count", [], "int32", tf.initializers.zeros()); // saved by Keras, unused at inference
      this.built = true;
    }
    call(inputs: TF.Tensor | TF.Tensor[]) {
      const x = Array.isArray(inputs) ? inputs[0] : inputs;
      // Floor the divisor like Keras does. The wrist landmark is always exactly 0 after normalisation,
      // so its stored variance is 0; a bare division would give 0/0 = NaN and poison every prediction.
      const std = tf.maximum(tf.sqrt(this.variance.read()), 1e-7);
      return tf.div(tf.sub(x, this.mean.read()), std);
    }
    computeOutputShape(s: TF.Shape | TF.Shape[]) { return s; }
  }
  tf.serialization.registerClass(FeatureNormalizer);
  layerRegistered = true;
}

export class AslClassifier {
  private tf!: typeof TF;
  private model!: TF.LayersModel;
  private landmarker!: HandLandmarker;
  private labels: string[] = [];
  private lastVideoTime = -1;

  async load() {
    const [tf, vision] = await Promise.all([import("@tensorflow/tfjs"), import("@mediapipe/tasks-vision")]);
    this.tf = tf;
    await tf.ready();
    registerNormalizationLayer(tf);

    const [model, labels] = await Promise.all([
      tf.loadLayersModel(MODEL_URL),
      fetch(LABELS_URL).then((r) => r.json() as Promise<string[]>),
    ]);
    this.model = model;
    this.labels = labels;

    const fileset = await vision.FilesetResolver.forVisionTasks(WASM_URL);
    const options = {
      runningMode: "VIDEO" as const,
      numHands: 2,
      minHandDetectionConfidence: 0.6,
      minHandPresenceConfidence: 0.6,
      minTrackingConfidence: 0.6,
    };
    try {
      this.landmarker = await vision.HandLandmarker.createFromOptions(fileset, {
        ...options,
        baseOptions: { modelAssetPath: HAND_TASK_URL, delegate: "GPU" },
      });
    } catch {
      this.landmarker = await vision.HandLandmarker.createFromOptions(fileset, {
        ...options,
        baseOptions: { modelAssetPath: HAND_TASK_URL, delegate: "CPU" },
      });
    }
  }

  /** Classify the current video frame. Returns null if the frame hasn't changed since the last call. */
  async classify(video: HTMLVideoElement): Promise<SignFrame | null> {
    if (video.readyState < 2 || video.currentTime === this.lastVideoTime) return null;
    this.lastVideoTime = video.currentTime;

    const result = this.landmarker.detectForVideo(video, performance.now());
    const detected = (result.landmarks ?? []) as NormalizedLandmark[][];
    const valid: { lm: NormalizedLandmark[]; features: number[] }[] = [];
    for (const lm of detected) {
      const features = normalizeLandmarks(lm);
      if (features) valid.push({ lm, features });
    }
    if (valid.length === 0) return { handPresent: false, handCount: 0 };

    const probs = this.tf.tidy(() =>
      this.model.predict(this.tf.tensor2d(valid.map((v) => v.features), [valid.length, 63])) as TF.Tensor,
    );
    const data = await probs.data();
    probs.dispose();

    const numLabels = this.labels.length;
    let bestHandIdx = 0;
    let bestLabelIdx = 0;
    let bestConf = -1;
    for (let h = 0; h < valid.length; h++) {
      const offset = h * numLabels;
      for (let i = 0; i < numLabels; i++) {
        const c = data[offset + i];
        if (c > bestConf) { bestConf = c; bestHandIdx = h; bestLabelIdx = i; }
      }
    }

    const toHandFrame = (lm: NormalizedLandmark[], features: number[]): HandFrame => ({
      shape: features,
      x: lm[0].x,
      y: lm[0].y,
      size: Math.hypot(lm[9].x - lm[0].x, lm[9].y - lm[0].y),
    });

    const hands = valid.map((v) => toHandFrame(v.lm, v.features));
    const allLandmarks = valid.map((v) => v.lm.map((p) => ({ x: p.x, y: p.y })));
    const rawHands = valid.map((v) => v.lm.map((p) => ({ x: p.x, y: p.y, z: p.z })));

    return {
      handPresent: true,
      handCount: valid.length,
      label: this.labels[bestLabelIdx],
      confidence: bestConf,
      landmarks: allLandmarks[bestHandIdx],
      allLandmarks,
      hand: hands[bestHandIdx],
      hands,
      rawHands,
    };
  }

  dispose() {
    this.model?.dispose();
    this.landmarker?.close();
  }
}
