/** Which scheduled lectures are due a reminder? Pure, so the timing rules can be tested. */
export interface SchedulableSession {
  id: string;
  status: string;
  scheduledFor: Date | null;
  reminderSentAt: Date | null;
}

export const REMINDER_WINDOW_MIN = 20;

/** Scheduled, not yet reminded, and starting within the next REMINDER_WINDOW_MIN minutes (or just late, up to 10 minutes). */
export function dueForReminder<T extends SchedulableSession>(sessions: T[], now: Date, windowMin = REMINDER_WINDOW_MIN): T[] {
  const t = now.getTime();
  return sessions.filter((s) => {
    if (s.status !== "SCHEDULED" || s.reminderSentAt || !s.scheduledFor) return false;
    const start = s.scheduledFor.getTime();
    return start - t <= windowMin * 60_000 && start - t >= -10 * 60_000;
  });
}

/** "in 12 minutes", "at 3:30 PM" … in plain words for the email. */
export function whenPhrase(start: Date, now: Date): string {
  const mins = Math.round((start.getTime() - now.getTime()) / 60_000);
  if (mins <= 0) return "now";
  if (mins < 60) return `in ${mins} minute${mins === 1 ? "" : "s"}`;
  return `at ${start.toUTCString().slice(17, 22)} UTC`;
}
