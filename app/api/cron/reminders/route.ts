import { NextRequest, NextResponse } from "next/server";
import { timingSafeEqual } from "node:crypto";
import { prisma } from "@/lib/db";
import { sendEmail } from "@/lib/email";
import { lectureReminder } from "@/lib/emailTemplates";
import { dueForReminder, whenPhrase } from "@/lib/reminders";

export const runtime = "nodejs";

/**
 * Emails a reminder to everyone enrolled in a scheduled lecture that starts within 20 minutes.
 * Call it every few minutes from a scheduler (README: "Lecture reminders"):
 *   curl -H "Authorization: Bearer $CRON_SECRET" https://your-app/api/cron/reminders
 * Disabled unless CRON_SECRET is set. Safe to call repeatedly: each lecture is only reminded once.
 */
export async function GET(req: NextRequest) {
  const secret = process.env.CRON_SECRET;
  if (!secret) return NextResponse.json({ error: "Reminders are disabled: set CRON_SECRET" }, { status: 503 });

  const given = Buffer.from(req.headers.get("authorization")?.replace(/^Bearer\s+/i, "") ?? "");
  const want = Buffer.from(secret);
  if (given.length !== want.length || !timingSafeEqual(given, want)) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const now = new Date();
  const notSent = { OR: [{ reminderSentAt: null }, { reminderSentAt: { isSet: false } }] };
  const candidates = await prisma.classroomSession.findMany({
    where: { status: "SCHEDULED", ...notSent, scheduledFor: { not: null, lte: new Date(now.getTime() + 25 * 60_000) } },
    take: 50,
    select: { id: true, title: true, status: true, scheduledFor: true, reminderSentAt: true, host: { select: { email: true, name: true } }, enrollments: { select: { user: { select: { email: true, name: true, emailVerified: true } } } } },
  });

  const base = (process.env.APP_URL ?? new URL(req.url).origin).replace(/\/+$/, "");
  let lectures = 0, emails = 0, failed = 0;
  for (const room of dueForReminder(candidates, now)) {
    // Claim it first (one atomic write), so two overlapping runs can't both send.
    const claim = await prisma.classroomSession.updateMany({ where: { id: room.id, ...notSent }, data: { reminderSentAt: now } });
    if (claim.count !== 1) continue;
    lectures++;

    const people = [room.host, ...room.enrollments.map((e) => e.user)].filter((u) => u.email.includes("@") && (("emailVerified" in u ? u.emailVerified : true) as unknown));
    for (const p of people) {
      const r = await sendEmail({ to: { email: p.email, name: p.name }, ...lectureReminder(p.name, room.title, whenPhrase(room.scheduledFor!, now), `${base}/classroom/${room.id}`) });
      if (r.ok) emails++; else failed++;
    }
  }
  return NextResponse.json({ checked: candidates.length, remindedLectures: lectures, emailsSent: emails, emailsFailed: failed });
}
