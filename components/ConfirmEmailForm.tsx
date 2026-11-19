"use client";

import { useActionState } from "react";
import { confirmEmail, type AuthState } from "@/actions/auth";
import { primaryBtn } from "@/components/ui";

/** A button, not an automatic action, so mail scanners that pre-open links can't use up the link. */
export default function ConfirmEmailForm({ token, label }: { token: string; label: string }) {
  const [state, action, pending] = useActionState<AuthState, FormData>(confirmEmail, {});
  return (
    <form action={action} className="space-y-4">
      <input type="hidden" name="token" value={token} />
      {state.error && <p role="alert" className="rounded border border-bad p-3 font-medium text-bad">{state.error}</p>}
      <button className={`${primaryBtn} w-full`} disabled={pending}>{pending ? "Confirming…" : label}</button>
    </form>
  );
}
