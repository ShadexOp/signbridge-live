"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { AslClassifier, SignFrame } from "@/lib/signClassifier";
import { checkRecognitionAssets, describeCameraError, drawHand } from "@/lib/signCamera";

const FRAME_MS = 66; // ~15 fps

/** Camera + hand tracking + letter classification, with a skeleton overlay. Calls onFrame for every new video frame. */
export function useHandCamera(onFrame: (frame: SignFrame, now: number) => void) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const classifierRef = useRef<AslClassifier | null>(null);
  const onFrameRef = useRef(onFrame);
  onFrameRef.current = onFrame;

  const [active, setActive] = useState(false);
  const [status, setStatus] = useState<string | null>(null);

  const stop = useCallback(() => {
    streamRef.current?.getTracks().forEach((t) => t.stop());
    streamRef.current = null;
    setActive(false);
    drawHand(canvasRef.current, videoRef.current);
  }, []);

  const start = useCallback(async () => {
    try {
      setStatus("Checking recognition files…");
      const problem = await checkRecognitionAssets();
      if (problem) { setStatus(problem); return; }
      setStatus("Loading recognition model…");
      if (!classifierRef.current) {
        const { AslClassifier } = await import("@/lib/signClassifier");
        const c = new AslClassifier();
        await c.load();
        classifierRef.current = c;
      }
      const stream = await navigator.mediaDevices.getUserMedia({ video: { width: 640, height: 480, facingMode: "user" }, audio: false });
      streamRef.current = stream;
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        // A restart can interrupt a pending play(); that's harmless, so only real failures propagate.
        await videoRef.current.play().catch((e: unknown) => { if (!(e instanceof DOMException && e.name === "AbortError")) throw e; });
      }
      setActive(true);
      setStatus(null);
    } catch (e) {
      stop();
      classifierRef.current = null;
      console.error("camera start failed", e);
      setStatus(describeCameraError(e));
    }
  }, [stop]);

  useEffect(() => {
    if (!active) return;
    let stopped = false;
    let timer: ReturnType<typeof setTimeout>;
    const loop = async () => {
      if (stopped) return;
      try {
        const video = videoRef.current;
        const frame = video && (await classifierRef.current?.classify(video));
        if (frame) {
          drawHand(canvasRef.current, video, frame.allLandmarks ?? frame.landmarks);
          onFrameRef.current(frame, performance.now());
        }
      } catch (e) {
        console.error("frame failed", e);
      }
      timer = setTimeout(loop, FRAME_MS);
    };
    loop();
    return () => { stopped = true; clearTimeout(timer); };
  }, [active]);

  useEffect(() => () => { stop(); classifierRef.current?.dispose(); }, [stop]);

  return { videoRef, canvasRef, active, status, start, stop };
}
