"use client";

import { useRouter } from "next/navigation";
import { createContext, useCallback, useContext, useEffect, useRef, useState } from "react";
import type { LogEvent } from "@/lib/transcripts";

export interface Participant {
  id: string;
  name: string;
  joinedAt: string;
}

export interface CameraFeed {
  active: boolean;
  frame?: string;
}

export interface SignalMsg {
  kind: "host-status" | "join" | "need-fallback" | "offer" | "answer" | "ice";
  viewerId?: string;
  target?: "host" | "viewer";
  active?: boolean;
  sdp?: RTCSessionDescriptionInit;
  candidate?: RTCIceCandidateInit;
}

type SignalListener = (msg: SignalMsg) => void;

interface ClassroomLiveContextValue {
  sessionId: string;
  live: boolean;
  ended: boolean;
  connected: boolean;
  currentUserId: string;
  isHost: boolean;
  isAdmin: boolean;
  canSeeDeletedOriginal: boolean;
  hostId: string;
  hostName: string;
  logs: LogEvent[];
  participants: Participant[];
  onlineUserIds: string[];
  raisedUserIds: string[];
  camera: CameraFeed;
  cameraLive: boolean;
  deleteMessage: (logId: string) => Promise<boolean>;
  toggleHand: (raised: boolean) => Promise<void>;
  lowerStudentHand: (userId: string) => Promise<void>;
  clearAllHands: () => Promise<void>;
  sendSignal: (msg: SignalMsg, keepalive?: boolean) => Promise<void>;
  subscribeSignal: (fn: SignalListener) => () => void;
}

const ClassroomLiveContext = createContext<ClassroomLiveContextValue | null>(null);

export function useClassroomLive() {
  const ctx = useContext(ClassroomLiveContext);
  if (!ctx) throw new Error("useClassroomLive must be used inside ClassroomLiveProvider");
  return ctx;
}

interface ProviderProps {
  sessionId: string;
  live: boolean;
  currentUserId: string;
  isHost: boolean;
  isAdmin: boolean;
  canSeeDeletedOriginal: boolean;
  hostId: string;
  hostName: string;
  initialLogs: LogEvent[];
  initialParticipants: Participant[];
  initialCamera: CameraFeed;
  initialCameraLive: boolean;
  children: React.ReactNode;
}

export default function ClassroomLiveProvider({
  sessionId,
  live,
  currentUserId,
  isHost,
  isAdmin,
  canSeeDeletedOriginal,
  hostId,
  hostName,
  initialLogs,
  initialParticipants,
  initialCamera,
  initialCameraLive,
  children,
}: ProviderProps) {
  const router = useRouter();
  const [logs, setLogs] = useState<LogEvent[]>(initialLogs);
  const [participants, setParticipants] = useState<Participant[]>(initialParticipants);
  const [onlineUserIds, setOnlineUserIds] = useState<string[]>([]);
  const [raisedUserIds, setRaisedUserIds] = useState<string[]>([]);
  const [camera, setCamera] = useState<CameraFeed>(initialCamera);
  const [cameraLive, setCameraLive] = useState<boolean>(initialCameraLive);
  const [connected, setConnected] = useState(false);
  const [endedByStream, setEndedByStream] = useState(false);
  const ended = !live || endedByStream;

  const lastSeq = useRef(initialLogs.at(-1)?.seq ?? 0);
  const signalListeners = useRef(new Set<SignalListener>());

  useEffect(() => {
    if (!live) return;
    let es: EventSource | null = null;
    let retry: ReturnType<typeof setTimeout>;
    let delay = 1000;
    let cancelled = false;

    const connect = () => {
      es = new EventSource(`/api/classrooms/${sessionId}/stream?after=${lastSeq.current}`);
      es.onopen = () => {
        setConnected(true);
        delay = 1000;
      };
      es.onerror = () => {
        setConnected(false);
        es?.close();
        if (!cancelled) {
          retry = setTimeout(connect, delay);
          delay = Math.min(delay * 2, 15000);
        }
      };
      es.addEventListener("log", (e) => {
        const log = JSON.parse((e as MessageEvent).data) as LogEvent;
        if (log.seq <= lastSeq.current) return;
        lastSeq.current = log.seq;
        setLogs((prev) => [...prev, log]);
      });
      es.addEventListener("deleted", (e) => {
        const d = JSON.parse((e as MessageEvent).data) as {
          id: string;
          deletedByName: string;
          deletedByRole: string;
          keepText: boolean;
        };
        setLogs((prev) =>
          prev.map((l) =>
            l.id === d.id
              ? {
                  ...l,
                  text: d.keepText ? l.text : "",
                  deleted: true,
                  deletedByName: d.deletedByName,
                  deletedByRole: d.deletedByRole,
                }
              : l,
          ),
        );
      });
      es.addEventListener("camera", (e) => {
        const c = JSON.parse((e as MessageEvent).data) as CameraFeed;
        setCamera(c.active ? { active: true, frame: c.frame } : { active: false });
        if (c.active) setCameraLive(true);
      });
      es.addEventListener("signal", (e) => {
        const msg = JSON.parse((e as MessageEvent).data) as SignalMsg;
        if (msg.kind === "host-status") {
          setCameraLive(!!msg.active);
          if (!msg.active) setCamera({ active: false });
        }
        signalListeners.current.forEach((fn) => fn(msg));
      });
      es.addEventListener("presence", (e) => {
        const p = JSON.parse((e as MessageEvent).data) as { onlineUserIds: string[]; raisedUserIds: string[] };
        setOnlineUserIds(p.onlineUserIds ?? []);
        setRaisedUserIds(p.raisedUserIds ?? []);
      });
      es.addEventListener("participants", (e) => {
        const p = JSON.parse((e as MessageEvent).data) as { participants: Participant[] };
        setParticipants(p.participants ?? []);
      });
      es.addEventListener("removed", () => {
        cancelled = true;
        clearTimeout(retry);
        es?.close();
        router.push("/dashboard?removed=1");
      });
      es.addEventListener("ended", () => {
        cancelled = true;
        clearTimeout(retry);
        setConnected(false);
        setEndedByStream(true);
        setCameraLive(false);
        setCamera({ active: false });
        es?.close();
        router.refresh();
      });
    };

    connect();
    return () => {
      cancelled = true;
      clearTimeout(retry);
      es?.close();
    };
  }, [sessionId, live, router]);

  const deleteMessage = useCallback(async (logId: string) => {
    try {
      const res = await fetch(`/api/transcripts/${logId}`, { method: "DELETE" });
      if (!res.ok) return false;
      const data = (await res.json()) as { deletedByName?: string; deletedByRole?: string };
      setLogs((prev) =>
        prev.map((l) =>
          l.id === logId
            ? {
                ...l,
                text: canSeeDeletedOriginal ? l.text : "",
                deleted: true,
                deletedByName: data.deletedByName ?? l.deletedByName ?? null,
                deletedByRole: data.deletedByRole ?? l.deletedByRole ?? null,
              }
            : l,
        ),
      );
      return true;
    } catch {
      return false;
    }
  }, [canSeeDeletedOriginal]);

  const toggleHand = useCallback(async (raised: boolean) => {
    const res = await fetch(`/api/classrooms/${sessionId}/hand`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ raised }),
    }).catch(() => null);
    if (res?.ok) {
      const data = (await res.json()) as { onlineUserIds: string[]; raisedUserIds: string[] };
      setOnlineUserIds(data.onlineUserIds);
      setRaisedUserIds(data.raisedUserIds);
    }
  }, [sessionId]);

  const lowerStudentHand = useCallback(async (userId: string) => {
    const res = await fetch(`/api/classrooms/${sessionId}/hand`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ targetUserId: userId, raised: false }),
    }).catch(() => null);
    if (res?.ok) {
      const data = (await res.json()) as { onlineUserIds: string[]; raisedUserIds: string[] };
      setOnlineUserIds(data.onlineUserIds);
      setRaisedUserIds(data.raisedUserIds);
    }
  }, [sessionId]);

  const clearAllHands = useCallback(async () => {
    const res = await fetch(`/api/classrooms/${sessionId}/hand`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ clearAll: true }),
    }).catch(() => null);
    if (res?.ok) {
      const data = (await res.json()) as { onlineUserIds: string[]; raisedUserIds: string[] };
      setOnlineUserIds(data.onlineUserIds);
      setRaisedUserIds(data.raisedUserIds);
    }
  }, [sessionId]);

  const sendSignal = useCallback(async (msg: SignalMsg, keepalive = false) => {
    await fetch(`/api/classrooms/${sessionId}/signal`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(msg),
      keepalive,
    }).catch(() => {});
  }, [sessionId]);

  const subscribeSignal = useCallback((fn: SignalListener) => {
    signalListeners.current.add(fn);
    return () => { signalListeners.current.delete(fn); };
  }, []);

  return (
    <ClassroomLiveContext.Provider
      value={{
        sessionId,
        live,
        ended,
        connected,
        currentUserId,
        isHost,
        isAdmin,
        canSeeDeletedOriginal,
        hostId,
        hostName,
        logs,
        participants,
        onlineUserIds,
        raisedUserIds,
        camera,
        cameraLive,
        deleteMessage,
        toggleHand,
        lowerStudentHand,
        clearAllHands,
        sendSignal,
        subscribeSignal,
      }}
    >
      {children}
    </ClassroomLiveContext.Provider>
  );
}
