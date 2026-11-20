import assert from "node:assert/strict";
import { dueForReminder, whenPhrase, type SchedulableSession } from "../lib/reminders";

const now = new Date("2026-03-02T09:00:00Z");
const at = (min: number) => new Date(now.getTime() + min * 60_000);
const s = (id: string, over: Partial<SchedulableSession> = {}): SchedulableSession => ({ id, status: "SCHEDULED", scheduledFor: at(10), reminderSentAt: null, ...over });

const due = dueForReminder([
  s("soon"), s("far", { scheduledFor: at(120) }), s("edge", { scheduledFor: at(20) }), s("justOver", { scheduledFor: at(21) }),
  s("lateOk", { scheduledFor: at(-5) }), s("tooLate", { scheduledFor: at(-30) }),
  s("done", { reminderSentAt: at(-1) }), s("live", { status: "LIVE" }), s("ended", { status: "ENDED" }), s("noTime", { scheduledFor: null }),
], now).map((x) => x.id);
assert.deepEqual(due, ["soon", "edge", "lateOk"], `got ${due}`);
assert.equal(whenPhrase(at(12), now), "in 12 minutes"); assert.equal(whenPhrase(at(1), now), "in 1 minute"); assert.equal(whenPhrase(at(-2), now), "now");
assert.equal(whenPhrase(at(90), now), "at 10:30 UTC");
console.log("reminder timing: all tests passed");
