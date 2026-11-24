"use server";

import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/db";
import { getSession } from "@/lib/session";
import { isId } from "@/lib/ids";
import { cleanWord, parseSamples, serializeSamples } from "@/lib/customSigns";

const MAX_SIGNS = 30;

export type SaveSignResult = { ok: true; id: string; word: string; samples: string } | { ok: false; error: string };

/** Saves (or replaces) a sign the person taught the app. Everything from the browser is re-validated here. */
export async function saveCustomSign(wordRaw: string, samplesJson: string): Promise<SaveSignResult> {
  const session = await getSession();
  if (!session) return { ok: false, error: "Your session has expired. Sign in again." };

  const word = cleanWord(wordRaw);
  if (word.length < 2) return { ok: false, error: "Give the sign a name of at least 2 characters." };
  const samples = parseSamples(samplesJson);
  if (!samples || samples.length < 2) return { ok: false, error: "Record at least 2 samples of the sign." };

  const existing = await prisma.customSign.findUnique({ where: { userId_word: { userId: session.userId, word } }, select: { id: true } });
  if (!existing && (await prisma.customSign.count({ where: { userId: session.userId } })) >= MAX_SIGNS) {
    return { ok: false, error: `You can teach up to ${MAX_SIGNS} signs. Delete one first.` };
  }

  const stored = serializeSamples(samples);
  const row = await prisma.customSign.upsert({
    where: { userId_word: { userId: session.userId, word } },
    create: { userId: session.userId, word, samples: stored },
    update: { samples: stored },
    select: { id: true },
  });
  revalidatePath("/signs");
  return { ok: true, id: row.id, word, samples: stored };
}

export async function deleteCustomSign(id: string): Promise<boolean> {
  const session = await getSession();
  if (!session || !isId(id)) return false;
  const { count } = await prisma.customSign.deleteMany({ where: { id, userId: session.userId } }); // ownership is part of the query
  revalidatePath("/signs");
  return count === 1;
}
