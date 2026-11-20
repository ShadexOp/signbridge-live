import "server-only";
import Redis from "ioredis";

/**
 * Pub/sub fans transcript lines out to every connected viewer.
 *   - REDIS_URL set:   Redis, so several server processes can share live sessions.
 *   - REDIS_URL unset: an in-process bus. Zero setup, ideal for local development and a single server.
 *   - one shared publisher connection
 *   - one shared subscriber connection with per-channel reference counting,
 *     so 200 students in one classroom cost one Redis subscription, not 200.
 */
type Listener = (message: string) => void;
interface Store { pub?: Redis; sub?: Redis; listeners?: Map<string, Set<Listener>> }
const g = globalThis as unknown as { __redis?: Store };
const store: Store = (g.__redis ??= {});
const listeners = (store.listeners ??= new Map<string, Set<Listener>>());

function connect(name: string) {
  const client = new Redis(process.env.REDIS_URL ?? "redis://127.0.0.1:6379", {
    maxRetriesPerRequest: 2,
    enableOfflineQueue: true,
  });
  // Without a handler, a Redis outage would crash the process with an unhandled 'error' event.
  client.on("error", (e) => console.error(`[redis:${name}]`, e.message));
  return client;
}

export const redisEnabled = () => !!process.env.REDIS_URL;

export function publisher(): { publish(channel: string, message: string): Promise<unknown> } {
  if (!redisEnabled()) {
    return { publish: async (channel, message) => { listeners.get(channel)?.forEach((fn) => fn(message)); } };
  }
  return (store.pub ??= connect("pub"));
}

function subscriber() {
  if (!store.sub) {
    const sub = connect("sub");
    sub.on("message", (channel, message) => listeners.get(channel)?.forEach((fn) => fn(message)));
    store.sub = sub;
  }
  return store.sub;
}

/** Subscribe to a channel; resolves to an unsubscribe function. Rejects if Redis is unreachable. */
export async function subscribe(channel: string, fn: Listener): Promise<() => void> {
  if (!redisEnabled()) {
    const set = listeners.get(channel) ?? new Set<Listener>();
    listeners.set(channel, set);
    set.add(fn);
    return () => { set.delete(fn); if (set.size === 0) listeners.delete(channel); };
  }
  const sub = subscriber();
  let set = listeners.get(channel);
  if (!set) {
    set = new Set();
    listeners.set(channel, set);
    await Promise.race([
      sub.subscribe(channel),
      new Promise((_, reject) => setTimeout(() => reject(new Error("Redis subscribe timed out")), 4000)),
    ]).catch((e) => {
      listeners.delete(channel);
      throw e;
    });
  }
  set.add(fn);
  return () => {
    const s = listeners.get(channel);
    if (!s) return;
    s.delete(fn);
    if (s.size === 0) {
      listeners.delete(channel);
      void sub.unsubscribe(channel).catch(() => {});
    }
  };
}
