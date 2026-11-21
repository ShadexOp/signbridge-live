/**
 * Microphone capture for server-side speech recognition (Whisper).
 *
 * Whisper transcribes complete chunks of audio, not a live word stream, so we cut the microphone
 * into utterances: record while someone is speaking, and when they pause, hand the finished
 * utterance to `onUtterance` as a 16-bit mono WAV. A simple energy-based voice detector with an
 * adaptive noise floor decides when speech starts and stops.
 */
export interface RecorderOptions {
  onUtterance: (wav: Blob) => void;
  onLevel?: (rms: number) => void;
  silenceMs?: number;    // pause length that ends an utterance
  maxUtteranceMs?: number;
  minSpeechMs?: number;  // ignore blips shorter than this
}

export interface RecorderHandle { stop: () => Promise<void> }

const WORKLET = `
class Tap extends AudioWorkletProcessor {
  process(inputs) {
    const ch = inputs[0] && inputs[0][0];
    if (ch) this.port.postMessage(ch.slice(0));
    return true;
  }
}
registerProcessor("pcm-tap", Tap);`;

export async function startUtteranceRecorder(opts: RecorderOptions): Promise<RecorderHandle> {
  const { silenceMs = 700, maxUtteranceMs = 12000, minSpeechMs = 400 } = opts;

  const stream = await navigator.mediaDevices.getUserMedia({
    audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true, autoGainControl: true },
  });

  // Ask for 16 kHz (Whisper's native rate) to keep uploads small; browsers that refuse use their own rate.
  let ctx: AudioContext;
  try { ctx = new AudioContext({ sampleRate: 16000 }); } catch { ctx = new AudioContext(); }
  const rate = ctx.sampleRate;

  const url = URL.createObjectURL(new Blob([WORKLET], { type: "application/javascript" }));
  await ctx.audioWorklet.addModule(url);
  URL.revokeObjectURL(url);

  const source = ctx.createMediaStreamSource(stream);
  const node = new AudioWorkletNode(ctx, "pcm-tap");
  source.connect(node); // the node has no output, so nothing is played back

  const preRollMax = Math.ceil((0.25 * rate) / 128); // keep ~250 ms before speech starts
  let preRoll: Float32Array[] = [];
  let chunks: Float32Array[] = [];
  let speaking = false;
  let speechSamples = 0;
  let silentSamples = 0;
  let totalSamples = 0;
  let noiseFloor = 0.005;

  const emit = () => {
    if (speechSamples / rate * 1000 >= minSpeechMs) opts.onUtterance(encodeWav(chunks, rate));
    chunks = []; preRoll = []; speaking = false; speechSamples = 0; silentSamples = 0; totalSamples = 0;
  };

  node.port.onmessage = (e: MessageEvent<Float32Array>) => {
    const frame = e.data;
    let sum = 0;
    for (let i = 0; i < frame.length; i++) sum += frame[i] * frame[i];
    const rms = Math.sqrt(sum / frame.length);
    opts.onLevel?.(rms);

    const threshold = Math.max(0.012, noiseFloor * 3);
    const loud = rms > threshold;

    if (!speaking) {
      noiseFloor = noiseFloor * 0.95 + rms * 0.05; // learn the room's background level while idle
      preRoll.push(frame);
      if (preRoll.length > preRollMax) preRoll.shift();
      if (loud) { speaking = true; chunks = [...preRoll]; preRoll = []; speechSamples = frame.length; }
      return;
    }

    chunks.push(frame);
    totalSamples += frame.length;
    if (loud) { speechSamples += frame.length; silentSamples = 0; } else { silentSamples += frame.length; }

    if ((silentSamples / rate) * 1000 >= silenceMs || (totalSamples / rate) * 1000 >= maxUtteranceMs) emit();
  };

  return {
    stop: async () => {
      node.port.onmessage = null;
      if (speaking) emit(); // don't lose the sentence in progress
      source.disconnect();
      stream.getTracks().forEach((t) => t.stop());
      await ctx.close();
    },
  };
}

function encodeWav(chunks: Float32Array[], sampleRate: number): Blob {
  const length = chunks.reduce((n, c) => n + c.length, 0);
  const buf = new ArrayBuffer(44 + length * 2);
  const v = new DataView(buf);
  const str = (o: number, s: string) => [...s].forEach((ch, i) => v.setUint8(o + i, ch.charCodeAt(0)));
  str(0, "RIFF"); v.setUint32(4, 36 + length * 2, true); str(8, "WAVE"); str(12, "fmt ");
  v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true);
  v.setUint32(24, sampleRate, true); v.setUint32(28, sampleRate * 2, true);
  v.setUint16(32, 2, true); v.setUint16(34, 16, true); str(36, "data"); v.setUint32(40, length * 2, true);
  let o = 44;
  for (const c of chunks)
    for (let i = 0; i < c.length; i++, o += 2) {
      const s = Math.max(-1, Math.min(1, c[i]));
      v.setInt16(o, s < 0 ? s * 0x8000 : s * 0x7fff, true);
    }
  return new Blob([buf], { type: "audio/wav" });
}
