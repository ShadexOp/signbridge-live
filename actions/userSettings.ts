"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { getSession } from "@/lib/session";
import { LANGUAGE_CODES } from "@/lib/languages";

const settingsSchema = z.object({
  // Unchecked checkboxes are absent from FormData; checked ones send "on".
  highContrast: z.preprocess((v) => v === "on" || v === "true", z.boolean()),
  fontScale: z.coerce.number().int().min(80, "Choose 80% or larger").max(250, "Choose 250% or smaller"),
  preferredLang: z.enum(LANGUAGE_CODES, { message: "Choose a language from the list" }),
});

export interface SettingsState {
  ok: boolean;
  message: string;
  fieldErrors?: Partial<Record<"highContrast" | "fontScale" | "preferredLang", string[]>>;
}

/**
 * Save the signed-in user's accessibility preferences.
 * Signature matches React's useActionState: (previousState, formData) => newState.
 */
export async function saveUserSettings(_prev: SettingsState, formData: FormData): Promise<SettingsState> {
  // Identity comes from the session, never from form data.
  const session = await getSession();
  if (!session) return { ok: false, message: "Your session has expired. Sign in again." };

  const parsed = settingsSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) {
    return { ok: false, message: "Some settings need attention.", fieldErrors: parsed.error.flatten().fieldErrors };
  }

  try {
    await prisma.user.update({ where: { id: session.userId }, data: parsed.data });
  } catch {
    return { ok: false, message: "Couldn't save your settings. Try again." };
  }

  revalidatePath("/dashboard");
  revalidatePath("/classroom/[id]", "page");
  return { ok: true, message: "Settings saved." };
}
