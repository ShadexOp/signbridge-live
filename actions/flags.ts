"use server";

import { prisma } from "@/lib/db";
import { getSession } from "@/lib/session";
import { checkAccess } from "@/lib/transcripts";
import { isId } from "@/lib/ids";

/** Toggle the signed-in student's flag on a caption line. Returns false if the change failed. */
export async function toggleFlag(logId: string): Promise<boolean> {
  const session = await getSession();
  if (!session || session.role !== "STUDENT" || !isId(logId)) return false;

  try {
    const log = await prisma.transcriptLog.findUnique({ where: { id: logId }, select: { sessionId: true } });
    if (!log) return false;
    // A student may only flag lines in classrooms they have joined.
    const access = await checkAccess(log.sessionId, session);
    if (!access.ok) return false;

    const key = { userId_logId: { userId: session.userId, logId } };
    if (await prisma.flag.findUnique({ where: key })) await prisma.flag.delete({ where: key });
    else await prisma.flag.create({ data: { userId: session.userId, logId } });
    return true;
  } catch {
    return false;
  }
}
