"use client";

import { useActionState } from "react";
import { saveUserSettings, type SettingsState } from "@/actions/userSettings";
import { LANGUAGES } from "@/lib/languages";
import { Field, inputCls, primaryBtn } from "@/components/ui";

interface Props { highContrast: boolean; fontScale: number; preferredLang: string }

export default function SettingsForm({ highContrast, fontScale, preferredLang }: Props) {
  const [state, action, pending] = useActionState<SettingsState, FormData>(saveUserSettings, { ok: false, message: "" });
  const fe = state.fieldErrors ?? {};

  return (
    <form action={action} className="max-w-md space-y-5">
      <label className="flex min-h-11 items-center gap-3">
        <input type="checkbox" name="highContrast" defaultChecked={highContrast} className="h-5 w-5" />
        High contrast captions (yellow on black)
      </label>
      <Field id="fontScale" label="Caption text size (%)" hint="Between 80 and 250." error={fe.fontScale?.[0]}>
        <input id="fontScale" name="fontScale" type="number" min={80} max={250} step={10} defaultValue={fontScale} className={inputCls} />
      </Field>
      <Field id="preferredLang" label="Preferred spoken language" error={fe.preferredLang?.[0]}>
        <select id="preferredLang" name="preferredLang" defaultValue={preferredLang} className={inputCls}>
          {LANGUAGES.map((l) => <option key={l.code} value={l.code}>{l.label}</option>)}
        </select>
      </Field>
      <button className={primaryBtn} disabled={pending}>{pending ? "Saving…" : "Save settings"}</button>
      {state.message && <p role="status" className={state.ok ? "font-medium text-good" : "font-medium text-bad"}>{state.message}</p>}
    </form>
  );
}
