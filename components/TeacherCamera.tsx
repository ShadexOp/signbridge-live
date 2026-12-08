"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Video, VideoOff } from "lucide-react";
import { useClassroomLive, type SignalMsg } from "@/components/ClassroomLiveProvider";
import { describeCameraError } from "@/lib/signCamera";
import { primaryBtn, secondaryBtn } from "@/components/ui";

const RTC_CONFIG: RTCConfiguration = {
  iceServers: [
    { urls: "stun:stun.l.google.com:19302" },
    { urls: "stun:stun1.l.google.com:19302" },
  ],
};
const FALLBACK_INTERVAL_MS = 140; // ~7 fps lightweight fallback only if WebRTC fails

/**
 * Host: streams smooth direct WebRTC video to students (with automatic fast zero-DB JPEG fallback if a NAT blocks P2P).
 * Students: renders the live WebRTC stream (or fallback frames if P2P cannot connect).
 */
export default function TeacherCamera({ highContrast }: { highContrast: boolean }) {
  const { sessionId, live, ended, isHost, hostName, camera, cameraLive, sendSignal, subscribeSignal } = useClassroomLive();
  const [sharing, setSharing] = useState(false);
  const [fallbackNeeded, setFallbackNeeded] = useState(false);
  const [rtcConnected, setRtcConnected] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const localVideoRef = useRef<HTMLVideoElement>(null);
  const remoteVideoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const hostPeersRef = useRef(new Map<string, { pc: RTCPeerConnection; pendingIce: RTCIceCandidateInit[] }>());
  const inFlightRef = useRef(false);

  const closeHostPeers = useCallback(() => {
    for (const { pc } of hostPeersRef.current.values()) pc.close();
    hostPeersRef.current.clear();
  }, []);

  const notifyOff = useCallback(() => {
    void sendSignal({ kind: "host-status", active: false }, true);
    void fetch(`/api/classrooms/${sessionId}/camera`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ active: false }),
      keepalive: true,
    }).catch(() => {});
  }, [sendSignal, sessionId]);

  const stop = useCallback(() => {
    closeHostPeers();
    streamRef.current?.getTracks().forEach((t) => t.stop());
    streamRef.current = null;
    if (localVideoRef.current) localVideoRef.current.srcObject = null;
    setSharing(false);
    setFallbackNeeded(false);
    notifyOff();
  }, [closeHostPeers, notifyOff]);

  const start = useCallback(async () => {
    setError(null);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { width: { ideal: 640 }, height: { ideal: 480 }, frameRate: { ideal: 24, max: 30 }, facingMode: "user" },
        audio: false,
      });
      streamRef.current = stream;
      if (localVideoRef.current) {
        localVideoRef.current.srcObject = stream;
        await localVideoRef.current.play().catch((e: unknown) => {
          if (!(e instanceof DOMException && e.name === "AbortError")) throw e;
        });
      }
      setSharing(true);
      void sendSignal({ kind: "host-status", active: true });
    } catch (e) {
      stop();
      setError(describeCameraError(e));
    }
  }, [sendSignal, stop]);

  /* ---------- Host: WebRTC offerer + heartbeat ---------- */
  useEffect(() => {
    if (!isHost || !sharing || !live || ended) {
      closeHostPeers();
      streamRef.current?.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
      return;
    }

    const heartbeat = setInterval(() => {
      void sendSignal({ kind: "host-status", active: true });
    }, 15_000);

    const offSignal = subscribeSignal(async (msg: SignalMsg) => {
      const stream = streamRef.current;
      if (!stream || !msg.viewerId) return;
      const viewerId = msg.viewerId;

      if (msg.kind === "need-fallback") {
        setFallbackNeeded(true);
        return;
      }

      if (msg.kind === "join") {
        hostPeersRef.current.get(viewerId)?.pc.close();
        const pc = new RTCPeerConnection(RTC_CONFIG);
        const entry = { pc, pendingIce: [] as RTCIceCandidateInit[] };
        hostPeersRef.current.set(viewerId, entry);

        for (const track of stream.getVideoTracks()) pc.addTrack(track, stream);
        pc.onicecandidate = (ev) => {
          if (ev.candidate) {
            void sendSignal({ kind: "ice", viewerId, target: "viewer", candidate: ev.candidate.toJSON() });
          }
        };
        pc.onconnectionstatechange = () => {
          if (["failed", "closed"].includes(pc.connectionState)) {
            pc.close();
            if (hostPeersRef.current.get(viewerId)?.pc === pc) hostPeersRef.current.delete(viewerId);
          }
        };

        const offer = await pc.createOffer();
        await pc.setLocalDescription(offer);
        if (offer.sdp) {
          void sendSignal({ kind: "offer", viewerId, sdp: { type: offer.type, sdp: offer.sdp } });
        }
        return;
      }

      const peer = hostPeersRef.current.get(viewerId);
      if (!peer) return;

      if (msg.kind === "answer" && msg.sdp) {
        await peer.pc.setRemoteDescription(msg.sdp).catch(() => {});
        for (const c of peer.pendingIce) await peer.pc.addIceCandidate(c).catch(() => {});
        peer.pendingIce = [];
      } else if (msg.kind === "ice" && msg.target === "host" && msg.candidate) {
        if (peer.pc.remoteDescription) await peer.pc.addIceCandidate(msg.candidate).catch(() => {});
        else peer.pendingIce.push(msg.candidate);
      }
    });

    return () => {
      clearInterval(heartbeat);
      offSignal();
      closeHostPeers();
      notifyOff();
    };
  }, [isHost, sharing, live, ended, sendSignal, subscribeSignal, closeHostPeers, notifyOff]);

  /* ---------- Host: lightweight JPEG fallback only if a student's firewall blocks WebRTC ---------- */
  useEffect(() => {
    if (!isHost || !sharing || !fallbackNeeded || !live || ended) return;

    const canvas = document.createElement("canvas");
    canvas.width = 240;
    canvas.height = 180;
    const ctx = canvas.getContext("2d");

    const id = setInterval(async () => {
      const video = localVideoRef.current;
      if (!video || !ctx || video.readyState < 2 || inFlightRef.current) return;
      inFlightRef.current = true;
      try {
        ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
        const frame = canvas.toDataURL("image/jpeg", 0.45);
        await fetch(`/api/classrooms/${sessionId}/camera`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ active: true, frame }),
        });
      } catch {
        // Ignore transient network drops.
      } finally {
        inFlightRef.current = false;
      }
    }, FALLBACK_INTERVAL_MS);

    return () => clearInterval(id);
  }, [isHost, sharing, fallbackNeeded, live, ended, sessionId]);

  /* ---------- Student: WebRTC viewer + automatic fallback request ---------- */
  useEffect(() => {
    if (isHost || !live || ended || !cameraLive) return;

    const viewerId = typeof crypto !== "undefined" && crypto.randomUUID ? crypto.randomUUID() : `${Date.now()}-${Math.random()}`;
    const pc = new RTCPeerConnection(RTC_CONFIG);
    let pendingIce: RTCIceCandidateInit[] = [];
    let gotTrack = false;
    let fallbackAsked = false;

    const requestFallback = () => {
      if (fallbackAsked || gotTrack) return;
      fallbackAsked = true;
      void sendSignal({ kind: "need-fallback", viewerId });
    };

    const fallbackTimer = setTimeout(requestFallback, 5000);

    pc.ontrack = (ev) => {
      gotTrack = true;
      clearTimeout(fallbackTimer);
      const video = remoteVideoRef.current;
      if (video && ev.streams[0]) {
        video.srcObject = ev.streams[0];
        void video.play().catch(() => {});
      }
      setRtcConnected(true);
    };

    pc.onicecandidate = (ev) => {
      if (ev.candidate) {
        void sendSignal({ kind: "ice", viewerId, target: "host", candidate: ev.candidate.toJSON() });
      }
    };

    pc.onconnectionstatechange = () => {
      if (pc.connectionState === "failed" || pc.connectionState === "disconnected") {
        setRtcConnected(false);
        requestFallback();
      }
    };

    const offSignal = subscribeSignal(async (msg: SignalMsg) => {
      if (msg.viewerId !== viewerId) return;
      if (msg.kind === "offer" && msg.sdp) {
        await pc.setRemoteDescription(msg.sdp).catch(() => {});
        for (const c of pendingIce) await pc.addIceCandidate(c).catch(() => {});
        pendingIce = [];
        const answer = await pc.createAnswer();
        await pc.setLocalDescription(answer);
        if (answer.sdp) {
          void sendSignal({ kind: "answer", viewerId, sdp: { type: answer.type, sdp: answer.sdp } });
        }
      } else if (msg.kind === "ice" && msg.target === "viewer" && msg.candidate) {
        if (pc.remoteDescription) await pc.addIceCandidate(msg.candidate).catch(() => {});
        else pendingIce.push(msg.candidate);
      }
    });

    void sendSignal({ kind: "join", viewerId });

    return () => {
      clearTimeout(fallbackTimer);
      offSignal();
      pc.close();
      setRtcConnected(false);
    };
  }, [isHost, live, ended, cameraLive, sendSignal, subscribeSignal]);

  useEffect(() => () => {
    closeHostPeers();
    streamRef.current?.getTracks().forEach((t) => t.stop());
    streamRef.current = null;
  }, [closeHostPeers]);

  const tone = highContrast ? "bg-black text-yellow-300 border-yellow-300" : "bg-surface text-ink border-line";
  const activeShare = sharing && live && !ended;
  const studentHasVideo = !isHost && live && !ended && (rtcConnected || (camera.active && !!camera.frame));

  return (
    <section aria-labelledby="teacher-cam-h" className={`space-y-3 rounded-lg border-2 p-4 ${tone}`}>
      <div className="flex items-center justify-between gap-2">
        <h2 id="teacher-cam-h" className="text-lg font-semibold">
          {isHost ? "Your camera (visible to class)" : `${hostName}'s camera`}
        </h2>
        {(activeShare || studentHasVideo) && (
          <span className="rounded-full bg-caption px-2.5 py-0.5 text-xs font-semibold text-on-caption">Live</span>
        )}
      </div>

      {isHost ? (
        <>
          <div className="relative">
            <video
              ref={localVideoRef}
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
          <video
            ref={remoteVideoRef}
            autoPlay
            playsInline
            muted
            aria-label={`${hostName}'s live classroom camera`}
            className={`h-full w-full object-cover [transform:scaleX(-1)] ${rtcConnected && live && !ended ? "" : "hidden"}`}
          />
          {!rtcConnected && camera.active && camera.frame && live && !ended && (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={camera.frame}
              alt={`${hostName}'s live classroom camera`}
              className="h-full w-full object-cover [transform:scaleX(-1)]"
            />
          )}
          {!studentHasVideo && (
            <p className="flex h-full items-center justify-center px-4 text-center text-sm text-stage-ink">
              {!live || ended ? "Session has ended." : cameraLive ? "Connecting to teacher's camera…" : "Teacher's camera is off."}
            </p>
          )}
        </div>
      )}
    </section>
  );
}
