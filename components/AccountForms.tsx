"use client";

import { useActionState } from "react";
import { changeEmailAction, changePasswordAction, deleteAccountAction, updateName, type AccountState } from "@/actions/account";
import { logoutEverywhere } from "@/actions/auth";
import PasswordField from "@/components/PasswordField";
import { Field, inputCls, primaryBtn, secondaryBtn } from "@/components/ui";

const initial: AccountState = {};

function Result({ s }: { s: AccountState }) {
  return (
    <>
      {s.message && <p role="status" className={`text-sm font-medium ${s.ok ? "text-good" : "text-bad"}`}>{s.message}</p>}
      {s.devLink && <p className="break-all rounded border border-dashed border-line-strong p-2 text-sm">Development link: <a href={s.devLink} className="underline">{s.devLink}</a></p>}
    </>
  );
}

export function NameForm({ name }: { name: string }) {
  const [s, action, pending] = useActionState(updateName, initial);
  return (
    <form action={action} className="max-w-md space-y-3">
      <Field id="acc-name" label="Name" error={s.fieldErrors?.name?.[0]}>
        <input id="acc-name" name="name" defaultValue={name} required className={inputCls} autoComplete="name" />
      </Field>
      <button className={primaryBtn} disabled={pending}>{pending ? "Saving…" : "Save name"}</button>
      <Result s={s} />
    </form>
  );
}

export function EmailForm({ email }: { email: string }) {
  const [s, action, pending] = useActionState(changeEmailAction, initial);
  return (
    <form action={action} className="max-w-md space-y-3">
      <p className="text-sm text-muted">Current address: <strong className="text-ink">{email}</strong></p>
      <Field id="acc-email" label="New email address" error={s.fieldErrors?.email?.[0]}>
        <input id="acc-email" name="email" type="email" required className={inputCls} autoComplete="email" />
      </Field>
      <PasswordField id="acc-email-pw" name="password" label="Your password" autoComplete="current-password" error={s.fieldErrors?.password?.[0]} hint="We ask so nobody else can change your address." />
      <button className={primaryBtn} disabled={pending}>{pending ? "Sending…" : "Send confirmation link"}</button>
      <Result s={s} />
    </form>
  );
}

export function PasswordForm() {
  const [s, action, pending] = useActionState(changePasswordAction, initial);
  return (
    <form action={action} className="max-w-md space-y-3">
      <PasswordField id="pw-current" name="current" label="Current password" autoComplete="current-password" error={s.fieldErrors?.current?.[0]} />
      <PasswordField id="pw-next" name="next" label="New password" autoComplete="new-password" hint="At least 8 characters." error={s.fieldErrors?.next?.[0]} />
      <PasswordField id="pw-confirm" name="confirm" label="Confirm new password" autoComplete="new-password" error={s.fieldErrors?.confirm?.[0]} />
      <button className={primaryBtn} disabled={pending}>{pending ? "Saving…" : "Change password"}</button>
      <Result s={s} />
    </form>
  );
}

export function SignOutEverywhere() {
  return (
    <form action={logoutEverywhere} className="max-w-md space-y-2">
      <p className="text-sm text-muted">Signs you out on every phone, tablet and computer, including this one. Use it if you used a shared computer.</p>
      <button className={secondaryBtn}>Sign out everywhere</button>
    </form>
  );
}

export function DeleteForm() {
  const [s, action, pending] = useActionState(deleteAccountAction, initial);
  return (
    <form action={action} className="max-w-md space-y-3">
      <p className="text-sm">This permanently deletes your account and everything tied to it: lectures you host, your flags, notes and custom signs. It can&apos;t be undone.</p>
      <PasswordField id="del-pw" name="password" label="Your password" autoComplete="current-password" error={s.fieldErrors?.password?.[0]} />
      <Field id="del-confirm" label="Type DELETE to confirm" error={s.fieldErrors?.confirm?.[0]}>
        <input id="del-confirm" name="confirm" autoComplete="off" required className={inputCls} />
      </Field>
      <button className={`${secondaryBtn} border-bad text-bad`} disabled={pending}>{pending ? "Deleting…" : "Delete my account"}</button>
      <Result s={s} />
    </form>
  );
}
