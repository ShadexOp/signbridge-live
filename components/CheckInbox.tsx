"use client";

import { MailCheck } from "lucide-react";
import { useActionState } from "react";
import { resendVerification, type AuthState } from "@/actions/auth";
import { secondaryBtn } from "@/components/ui";

/** Shown after registering (and when sign-in is blocked on an unconfirmed email). */
export default function CheckInbox({ email, devLink, mailError, info }: { email: string; devLink?: string; mailError?: string; info?: string }) {
  const [state, action, pending] = useActionState<AuthState, FormData>(resendVerification, {});
  const shown = state.sent ?? { email, devLink, mailError };

  return (
    <div role="status" className="space-y-4">
      <div className="flex items-start gap-3">
        <MailCheck aria-hidden className="mt-1 h-7 w-7 shrink-0 text-good" />
        <div>
          <h2 className="text-xl font-bold">Check your inbox</h2>
          <p className="mt-1">We sent a confirmation link to <strong>{email}</strong>. Click it to finish setting up your account. It works for 24 hours.</p>
          <p className="mt-2 text-sm text-muted">Nothing there? Look in your spam folder.</p>
        </div>
      </div>

      {(state.info ?? info) && <p className="text-sm text-muted">{state.info ?? info}</p>}
      {(shown.mailError) && <p role="alert" className="rounded border border-bad p-3 text-sm font-medium text-bad">{shown.mailError}</p>}
      {state.error && <p role="alert" className="text-sm font-medium text-bad">{state.error}</p>}

      {shown.devLink && (
        <div className="rounded-lg border border-dashed border-line-strong bg-paper p-3 text-sm">
          <p className="font-semibold">Development mode: no email provider is set up.</p>
          <p className="mt-1">The email was printed in the server console. For convenience, here is the link:</p>
          <a href={shown.devLink} className="mt-1 block break-all font-medium underline underline-offset-4">{shown.devLink}</a>
        </div>
      )}

      <form action={action}>
        <input type="hidden" name="email" value={email} />
        <button className={secondaryBtn} disabled={pending}>{pending ? "Sending…" : "Send it again"}</button>
      </form>
    </div>
  );
}
