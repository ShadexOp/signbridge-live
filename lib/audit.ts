import "server-only";
import { prisma } from "@/lib/db";

export interface AuditEntry {
  actorId?: string | null;
  actorName?: string | null;
  action: string;
  target?: string | null;
  detail?: string | null;
}

/** Best-effort: a failure to write the log must never break what the person was doing. */
export async function audit(entry: AuditEntry): Promise<void> {
  try {
    await prisma.auditLog.create({
      data: {
        actorId: entry.actorId ?? null,
        actorName: entry.actorName?.slice(0, 120) ?? null,
        action: entry.action,
        target: entry.target?.slice(0, 200) ?? null,
        detail: entry.detail?.slice(0, 500) ?? null,
      },
    });
  } catch (e) {
    console.error("[audit] could not write entry", entry.action, e instanceof Error ? e.message : e);
  }
}
