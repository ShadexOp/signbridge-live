"use client";

import { useState } from "react";
import { Field, inputCls } from "@/components/ui";

interface Props {
  id: string; name: string; label: string; error?: string; hint?: string;
  autoComplete: "current-password" | "new-password";
  required?: boolean;
}

/** A password box with a "show password" switch, which helps people who can't see what they are typing. */
export default function PasswordField({ id, name, label, error, hint, autoComplete, required = true }: Props) {
  const [shown, setShown] = useState(false);
  return (
    <Field id={id} label={label} hint={hint} error={error}>
      <input id={id} name={name} type={shown ? "text" : "password"} autoComplete={autoComplete} required={required} minLength={autoComplete === "new-password" ? 8 : undefined}
        className={inputCls} aria-invalid={!!error} aria-describedby={[hint ? `${id}-hint` : "", error ? `${id}-error` : ""].filter(Boolean).join(" ") || undefined} />
      <label className="mt-1 inline-flex min-h-8 items-center gap-2 text-sm text-muted">
        <input type="checkbox" checked={shown} onChange={(e) => setShown(e.target.checked)} /> Show password
      </label>
    </Field>
  );
}
