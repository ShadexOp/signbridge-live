"use client";

import Link from "next/link";
import { useActionState, useState } from "react";
import { login, register, type AuthState } from "@/actions/auth";
import CheckInbox from "@/components/CheckInbox";
import PasswordField from "@/components/PasswordField";
import { Field, inputCls, primaryBtn } from "@/components/ui";

export default function AuthForm({ mode, next, inviteRequired }: { mode: "login" | "register"; next?: string; inviteRequired?: boolean }) {
  const [state, action, pending] = useActionState<AuthState, FormData>(mode === "login" ? login : register, {});
  const [role, setRole] = useState<"STUDENT" | "TEACHER">("STUDENT");
  const fe = state.fieldErrors ?? {};
  const aria = (k: string, has: boolean) => ({ "aria-invalid": has, "aria-describedby": has ? `${k}-error` : undefined });

  if (state.sent) return <CheckInbox email={state.sent.email} devLink={state.sent.devLink} mailError={state.sent.mailError} />;

  return (
    <form action={action} className="space-y-4" noValidate>
      {next && <input type="hidden" name="next" value={next} />}
      {state.error && <p role="alert" className="rounded border border-bad p-3 font-medium text-bad">{state.error}</p>}
      {state.needsVerification && <CheckInbox email={state.needsVerification.email} />}

      {mode === "register" && (
        <Field id="name" label="Full name" error={fe.name?.[0]}>
          <input id="name" name="name" autoComplete="name" required className={inputCls} {...aria("name", !!fe.name)} />
        </Field>
      )}
      <Field id="email" label={mode === "login" ? "Email or username" : "Email"} error={fe.email?.[0]}
        hint={mode === "register" ? "We'll send a confirmation link here." : undefined}>
        <input id="email" name="email" type={mode === "login" ? "text" : "email"} autoComplete={mode === "login" ? "username" : "email"} required className={inputCls} {...aria("email", !!fe.email)} />
      </Field>
      <PasswordField id="password" name="password" label="Password" autoComplete={mode === "login" ? "current-password" : "new-password"}
        hint={mode === "register" ? "At least 8 characters. Avoid common passwords." : undefined} error={fe.password?.[0]} />
      {mode === "register" && <PasswordField id="confirm" name="confirm" label="Confirm password" autoComplete="new-password" error={fe.confirm?.[0]} />}

      {mode === "register" && (
        <>
          <fieldset>
            <legend className="text-sm font-semibold">I am a</legend>
            <div className="mt-1 flex gap-6">
              <label className="flex min-h-11 items-center gap-2"><input type="radio" name="role" value="STUDENT" checked={role === "STUDENT"} onChange={() => setRole("STUDENT")} /> Student</label>
              <label className="flex min-h-11 items-center gap-2"><input type="radio" name="role" value="TEACHER" checked={role === "TEACHER"} onChange={() => setRole("TEACHER")} /> Teacher</label>
            </div>
            {fe.role && <p className="text-sm text-bad">{fe.role[0]}</p>}
          </fieldset>
          {inviteRequired && role === "TEACHER" && (
            <Field id="inviteCode" label="Teacher invite code" hint="Ask your school or administrator for the teacher code." error={fe.inviteCode?.[0]}>
              <input id="inviteCode" name="inviteCode" required className={inputCls} {...aria("inviteCode", !!fe.inviteCode)} />
            </Field>
          )}
        </>
      )}

      <button className={`${primaryBtn} w-full`} disabled={pending}>
        {pending ? "Please wait…" : mode === "login" ? "Sign in" : "Create account"}
      </button>
      {mode === "login" && <p className="text-center text-sm"><Link href="/forgot-password" className="underline underline-offset-4">Forgot your password?</Link></p>}
    </form>
  );
}
