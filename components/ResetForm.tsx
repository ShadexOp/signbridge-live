"use client";

import { useActionState } from "react";
import { resetPassword, type AuthState } from "@/actions/auth";
import PasswordField from "@/components/PasswordField";
import { primaryBtn } from "@/components/ui";

export default function ResetForm({ token }: { token: string }) {
  const [state, action, pending] = useActionState<AuthState, FormData>(resetPassword, {});
  return (
    <form action={action} className="space-y-4" noValidate>
      <input type="hidden" name="token" value={token} />
      {state.error && <p role="alert" className="rounded border border-bad p-3 font-medium text-bad">{state.error}</p>}
      <PasswordField id="password" name="password" label="New password" autoComplete="new-password" hint="At least 8 characters." error={state.fieldErrors?.password?.[0]} />
      <PasswordField id="confirm" name="confirm" label="Confirm new password" autoComplete="new-password" error={state.fieldErrors?.confirm?.[0]} />
      <button className={`${primaryBtn} w-full`} disabled={pending}>{pending ? "Saving…" : "Set new password"}</button>
    </form>
  );
}
