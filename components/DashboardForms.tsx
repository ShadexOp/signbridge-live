"use client";

import { useActionState, useState } from "react";
import { createClassroom, joinClassroom, type FormState } from "@/actions/sessions";
import { Field, inputCls, primaryBtn } from "@/components/ui";

export function CreateClassroomForm() {
  const [state, action, pending] = useActionState<FormState, FormData>(createClassroom, {});
  const [when, setWhen] = useState("");
  // datetime-local has no time zone, so the browser turns it into an exact instant before sending.
  const iso = when ? new Date(when).toISOString() : "";
  return (
    <form action={action} className="space-y-3">
      <Field id="title" label="Lecture title" error={state.error}>
        <input id="title" name="title" required minLength={3} maxLength={100} className={inputCls} aria-invalid={!!state.error} aria-describedby={state.error ? "title-error" : undefined} />
      </Field>
      <Field id="when" label="Start later? (optional)" hint="Leave empty to go live now. Students who have joined are emailed a reminder shortly before a scheduled start.">
        <input id="when" type="datetime-local" value={when} onChange={(e) => setWhen(e.target.value)} className={inputCls} />
      </Field>
      <input type="hidden" name="scheduledFor" value={iso} />
      <button className={primaryBtn} disabled={pending}>{pending ? "Creating…" : when ? "Schedule lecture" : "Start live session"}</button>
    </form>
  );
}

export function JoinClassroomForm() {
  const [state, action, pending] = useActionState<FormState, FormData>(joinClassroom, {});
  return (
    <form action={action} className="space-y-3">
      <Field id="code" label="Join code" hint="Your teacher shows a 6-character code at the top of the classroom." error={state.error}>
        <input id="code" name="code" required maxLength={6} autoCapitalize="characters" autoComplete="off" className={`${inputCls} uppercase tracking-widest`} aria-invalid={!!state.error} aria-describedby={state.error ? "code-error" : undefined} />
      </Field>
      <button className={primaryBtn} disabled={pending}>{pending ? "Joining…" : "Join classroom"}</button>
    </form>
  );
}
