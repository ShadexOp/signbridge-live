"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { getSession } from "@/lib/session";
import { isId } from "@/lib/ids";

export interface NoteState { ok?: boolean; error?: string }

const schema = z.object({
  sessionId: z.string().refine(isId, "Invalid classroom"),
  title: z.string().trim().min(2, "Add a title").max(120),
  content: z.string().trim().min(1, "Add some content").max(20000, "Notes are limited to 20,000 characters"),
});

/** Teachers attach supplementary notes (text or markdown) to a session. */
export async function addNote(_prev: NoteState, formData: FormData): Promise<NoteState> {
  const session = await getSession();
  if (!session) return { error: "Your session has expired. Sign in again." };

  const parsed = schema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { error: parsed.error.issues[0].message };

  const room = await prisma.classroomSession.findUnique({ where: { id: parsed.data.sessionId }, select: { hostId: true } });
  if (!room || room.hostId !== session.userId) return { error: "Only the host can add notes" };

  await prisma.lectureNote.create({ data: { ...parsed.data, authorId: session.userId } });
  revalidatePath(`/classroom/${parsed.data.sessionId}`);
  revalidatePath(`/lectures/${parsed.data.sessionId}`);
  return { ok: true };
}
