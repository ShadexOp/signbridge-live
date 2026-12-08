"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Video, VideoOff } from "lucide-react";
import { useClassroomLive } from "@/components/ClassroomLiveProvider";
import { describeCameraError } from "@/lib/signCamera";
import { primaryBtn, secondaryBtn } from "@/components/ui";

const SEND_INTERVAL_MS = 125; // ~8 fps

/**
 * Host: shares webcam video to all connected students via frame relay.
 * Students: displays the teacher's live video feed.
 */
export default function TeacherCamera({ highContrast }: { highContrast: boolean }) {
  const { sessionId, live, ended, isHost, hostName, camera } = useClassroomLive();
  const [sharing, setSharing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const inFlightRef = useRef(false);

  const notifyOff = useCallback(() => {
    void fetch(`/api/classrooms/${sessionId}/camera`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ active: false }),
      keepalive: true,
    }).catch(() => {});
  }, [sessionId]);

  const stop = useCallback(() => {
    streamRef.current?.getTracks().forEach((t) => t.stop());
    streamRef.current = null;
    if (videoRef.current) videoRef.current.srcObject = null;
    setSharing(false);
    notifyOff();
  }, [notifyOff]);

  const start = useCallback(async () => {
    setError(null);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { width: 480, height: 360, facingMode: "user" },
        audio: false,
      });
      streamRef.current = stream;
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        await videoRef.current.play().catch((e: unknown) => {
          if (!(e instanceof DOMException && e.name === "AbortError")) throw e;
        });
      }
      setSharing(true);
    } catch (e) {
      stop();
      setError(describeCameraError(e));
    }
  }, [stop]);

  useEffect(() => {
    if (!isHost || !sharing || !live || ended) {
      streamRef.current?.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
      return;
    }

    const canvas = document.createElement("canvas");
    canvas.width = 320;
    canvas.height = 240;
    const ctx = canvas.getContext("2d");

    const id = setInterval(async () => {
      const video = videoRef.current;
      if (!video || !ctx || video.readyState < 2 || inFlightRef.current) return;
      inFlightRef.current = true;
      try {
        ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
        const frame = canvas.toDataURL("image/jpeg", 0.55);
        await fetch(`/api/classrooms/${sessionId}/camera`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ active: true, frame }),
        });
      } catch {
        // Ignore transient network drops; next tick retries.
      } finally {
        inFlightRef.current = false;
      }
    }, SEND_INTERVAL_MS);

    return () => {
      clearInterval(id);
      notifyOff();
    };
  }, [isHost, sharing, live, ended, sessionId, notifyOff]);

  useEffect(() => () => {
    streamRef.current?.getTracks().forEach((t) => t.stop());
    streamRef.current = null;
  }, []);

  const tone = highContrast ? "bg-black text-yellow-300 border-yellow-300" : "bg-surface text-ink border-line";
  const activeShare = sharing && live && !ended;

  return (
    <section aria-labelledby="teacher-cam-h" className={`space-y-3 rounded-lg border-2 p-4 ${tone}`}>
      <div className="flex items-center justify-between gap-2">
        <h2 id="teacher-cam-h" className="text-lg font-semibold">
          {isHost ? "Your camera (visible to class)" : `${hostName}'s camera`}
        </h2>
        {(activeShare || (!isHost && camera.active)) && (
          <span className="rounded-full bg-caption px-2.5 py-0.5 text-xs font-semibold text-on-caption">Live</span>
        )}
      </div>

      {isHost ? (
        <>
          <div className="relative">
            <video
              ref={videoRef}
              muted
              playsInline
              aria-label="Your shared camera preview"
              className="aspect-[4/3] w-full rounded bg-stage object-cover [transform:scaleX(-1)]"
            />
            {!activeShare && (
              <p className="absolute inset-0 flex items-center justify-center px-4 text-center text-sm text-stage-ink">
                {live && !ended ? "Camera is off. Students cannot see your video yet." : "Session has ended."}
              </p>
            )}
          </div>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              disabled={!live || ended}
              onClick={activeShare ? stop : start}
              aria-pressed={activeShare}
              className={activeShare ? secondaryBtn : primaryBtn}
            >
              {activeShare ? <><VideoOff aria-hidden className="h-4 w-4" />Stop sharing camera</> : <><Video aria-hidden className="h-4 w-4" />Share camera with class</>}
            </button>
          </div>
          {error && <p role="alert" className="text-sm font-medium text-bad">{error}</p>}
        </>
      ) : (
        <div className="relative aspect-[4/3] w-full overflow-hidden rounded bg-stage">
          {camera.active && camera.frame ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={camera.frame}
              alt={`${hostName}'s live classroom camera`}
              className="h-full w-full object-cover [transform:scaleX(-1)]"
            />
          ) : (
            <p className="flex h-full items-center justify-center px-4 text-center text-sm text-stage-ink">
              {live && !ended ? "Teacher's camera is off." : "Session has ended."}
            </p>
          )}
        </div>
      )}
    </section>
  );
}
