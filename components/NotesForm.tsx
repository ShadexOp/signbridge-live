"use client";

import { useActionState, useRef } from "react";
import { addNote, type NoteState } from "@/actions/notes";
import { Field, inputCls, primaryBtn } from "@/components/ui";

export default function NotesForm({ sessionId }: { sessionId: string }) {
  const formRef = useRef<HTMLFormElement>(null);
  const [state, action, pending] = useActionState<NoteState, FormData>(async (prev, fd) => {
    const result = await addNote(prev, fd);
    if (result.ok) formRef.current?.reset();
    return result;
  }, {});

  return (
    <form ref={formRef} action={action} className="space-y-3">
      <input type="hidden" name="sessionId" value={sessionId} />
      <Field id="note-title" label="Note title"><input id="note-title" name="title" required className={inputCls} /></Field>
      <Field id="note-content" label="Content (plain text or markdown)">
        <textarea id="note-content" name="content" required rows={4} className={inputCls} />
      </Field>
      <button className={primaryBtn} disabled={pending}>{pending ? "Saving…" : "Share note"}</button>
      {state.error && <p role="alert" className="text-sm font-medium text-bad">{state.error}</p>}
      {state.ok && <p role="status" className="text-sm font-medium text-good">Note shared with the class.</p>}
    </form>
  );
}
