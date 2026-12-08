import "server-only";

export interface CameraState {
  active: boolean;
  frame?: string;
  updatedAt: number;
}

export interface PresenceSnapshot {
  onlineUserIds: string[];
  raisedUserIds: string[];
}

interface RoomLiveState {
  viewers: Map<string, number>; // userId -> active SSE connections
  hands: Map<string, number>;   // userId -> raised timestamp
  camera: CameraState;
}

const g = globalThis as unknown as { __classroomLive?: Map<string, RoomLiveState> };
const rooms = (g.__classroomLive ??= new Map<string, RoomLiveState>());

function roomFor(sessionId: string): RoomLiveState {
  let r = rooms.get(sessionId);
  if (!r) {
    r = { viewers: new Map(), hands: new Map(), camera: { active: false, updatedAt: 0 } };
    rooms.set(sessionId, r);
  }
  return r;
}

export function getPresence(sessionId: string): PresenceSnapshot {
  const r = rooms.get(sessionId);
  if (!r) return { onlineUserIds: [], raisedUserIds: [] };
  return {
    onlineUserIds: [...r.viewers.keys()],
    raisedUserIds: [...r.hands.keys()],
  };
}

export function addViewer(sessionId: string, userId: string): PresenceSnapshot {
  const r = roomFor(sessionId);
  r.viewers.set(userId, (r.viewers.get(userId) ?? 0) + 1);
  return getPresence(sessionId);
}

export function removeViewer(sessionId: string, userId: string): PresenceSnapshot {
  const r = rooms.get(sessionId);
  if (!r) return { onlineUserIds: [], raisedUserIds: [] };
  const next = (r.viewers.get(userId) ?? 1) - 1;
  if (next <= 0) {
    r.viewers.delete(userId);
    r.hands.delete(userId);
  } else {
    r.viewers.set(userId, next);
  }
  if (r.viewers.size === 0 && !r.camera.active) rooms.delete(sessionId);
  return getPresence(sessionId);
}

export function setHand(sessionId: string, userId: string, raised: boolean): PresenceSnapshot {
  const r = roomFor(sessionId);
  if (raised) r.hands.set(userId, Date.now());
  else r.hands.delete(userId);
  return getPresence(sessionId);
}

export function clearAllHands(sessionId: string): PresenceSnapshot {
  const r = rooms.get(sessionId);
  if (r) r.hands.clear();
  return getPresence(sessionId);
}

const CAMERA_TTL_MS = 6000;

export function setCameraFrame(sessionId: string, active: boolean, frame?: string): CameraState {
  const r = roomFor(sessionId);
  r.camera = active && frame ? { active: true, frame, updatedAt: Date.now() } : { active: false, updatedAt: Date.now() };
  return r.camera;
}

export function getCameraState(sessionId: string): { active: boolean; frame?: string } {
  const r = rooms.get(sessionId);
  if (!r || !r.camera.active || !r.camera.frame) return { active: false };
  if (Date.now() - r.camera.updatedAt > CAMERA_TTL_MS) {
    r.camera = { active: false, updatedAt: 0 };
    return { active: false };
  }
  return { active: true, frame: r.camera.frame };
}
