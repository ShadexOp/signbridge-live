"use client";

import { MailCheck } from "lucide-react";
import { useActionState } from "react";
import { forgotPassword, type AuthState } from "@/actions/auth";
import { Field, inputCls, primaryBtn } from "@/components/ui";

export default function ForgotForm() {
  const [state, action, pending] = useActionState<AuthState, FormData>(forgotPassword, {});

  if (state.sent) {
    return (
      <div role="status" className="space-y-3">
        <div className="flex items-start gap-3">
          <MailCheck aria-hidden className="mt-1 h-7 w-7 shrink-0 text-good" />
          <div>
            <h2 className="text-xl font-bold">Check your inbox</h2>
            <p className="mt-1">If an account uses <strong>{state.sent.email}</strong>, we have sent a link to choose a new password. It works for one hour.</p>
          </div>
        </div>
        {state.sent.mailError && <p role="alert" className="text-sm font-medium text-bad">{state.sent.mailError}</p>}
        {state.sent.devLink && (
          <div className="rounded-lg border border-dashed border-line-strong bg-paper p-3 text-sm">
            <p className="font-semibold">Development mode: no email provider is set up.</p>
            <a href={state.sent.devLink} className="mt-1 block break-all font-medium underline underline-offset-4">{state.sent.devLink}</a>
          </div>
        )}
      </div>
    );
  }

  return (
    <form action={action} className="space-y-4" noValidate>
      {state.error && <p role="alert" className="rounded border border-bad p-3 font-medium text-bad">{state.error}</p>}
      <Field id="email" label="Email" error={state.fieldErrors?.email?.[0]} hint="Enter the address you registered with.">
        <input id="email" name="email" type="email" autoComplete="email" required className={inputCls} aria-invalid={!!state.fieldErrors?.email} />
      </Field>
      <button className={`${primaryBtn} w-full`} disabled={pending}>{pending ? "Sending…" : "Send reset link"}</button>
    </form>
  );
}
