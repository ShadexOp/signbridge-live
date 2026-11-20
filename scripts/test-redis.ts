// Run with: npm run test:redis   (needs Redis running, e.g. `docker compose up -d redis`)
import assert from "node:assert/strict";
import { publisher, subscribe } from "../lib/redis";

// `npm run test:pubsub` exercises the in-memory bus; `npm run test:redis` needs a Redis server.
const mode = process.argv[2] ?? "local";
if (mode === "local") delete process.env.REDIS_URL;
else process.env.REDIS_URL ??= "redis://127.0.0.1:6379";

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function main() {
  const pub = publisher();
  const ch = `test:${Date.now()}`;
  const a: string[] = [], b: string[] = [];

  // Two viewers of the same classroom share one Redis subscription.
  const offA = await subscribe(ch, (m) => a.push(m));
  const offB = await subscribe(ch, (m) => b.push(m));
  for (let i = 1; i <= 20; i++) await pub.publish(ch, String(i));
  await wait(200);
  const expected = Array.from({ length: 20 }, (_, i) => String(i + 1));
  assert.deepEqual(a, expected, "viewer A receives all lines in order");
  assert.deepEqual(b, expected, "viewer B receives all lines in order");

  // A viewer leaving stops only their own delivery.
  offA();
  await pub.publish(ch, "21");
  await wait(100);
  assert.equal(a.length, 20);
  assert.equal(b.length, 21);

  // Last viewer leaving releases the channel; later viewers can subscribe again.
  offB();
  const c: string[] = [];
  const offC = await subscribe(ch, (m) => c.push(m));
  await pub.publish(ch, "22");
  await wait(100);
  assert.deepEqual(c, ["22"]);
  offC();

  // Channels are isolated from each other.
  const other: string[] = [];
  const offO = await subscribe(`${ch}:other`, (m) => other.push(m));
  await pub.publish(ch, "x");
  await wait(100);
  assert.equal(other.length, 0);
  offO();

  console.log(`pub/sub fan-out (${mode}): all tests passed`);
  process.exit(0);
}
main().catch((e) => { console.error(e); process.exit(1); });
