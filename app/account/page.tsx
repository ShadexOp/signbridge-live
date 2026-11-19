import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { prisma } from "@/lib/db";
import { getSession } from "@/lib/session";
import { DeleteForm, EmailForm, NameForm, PasswordForm, SignOutEverywhere } from "@/components/AccountForms";
import { PageHeader } from "@/components/ui";

export const metadata: Metadata = { title: "My account" };

function Section({ id, title, children }: { id: string; title: string; children: React.ReactNode }) {
  return (
    <section aria-labelledby={id} className="border-t border-line py-8">
      <h2 id={id} className="mb-4 text-2xl font-bold">{title}</h2>
      {children}
    </section>
  );
}

export default async function AccountPage({ searchParams }: { searchParams: Promise<{ emailChanged?: string }> }) {
  const session = await getSession();
  if (!session) redirect("/login?next=/account");
  const [{ emailChanged }, user] = await Promise.all([
    searchParams,
    prisma.user.findUnique({ where: { id: session.userId }, select: { name: true, email: true, role: true, emailVerified: true, createdAt: true, lastLoginAt: true } }),
  ]);
  if (!user) redirect("/login");
  const isAdmin = user.role === "ADMIN";

  return (
    <main id="main" className="mx-auto max-w-4xl px-4 py-10">
      <PageHeader title="My account">
        {user.role === "TEACHER" ? "Teacher" : isAdmin ? "Administrator" : "Student"} · member since {user.createdAt.toLocaleDateString()}
        {user.lastLoginAt && <> · last sign-in {user.lastLoginAt.toLocaleString()}</>}
      </PageHeader>
      {emailChanged && <p role="status" className="mb-4 rounded border border-good p-3 font-medium text-good">Your new email address is confirmed.</p>}

      <Section id="profile" title="Profile"><NameForm name={user.name} /></Section>
      {!isAdmin && (
        <Section id="email" title="Email address">
          <p className="mb-3 text-sm">{user.emailVerified ? <span className="font-medium text-good">Confirmed</span> : <span className="font-medium text-bad">Not confirmed</span>}</p>
          <EmailForm email={user.email} />
        </Section>
      )}
      <Section id="password" title="Password"><PasswordForm /></Section>
      <Section id="access" title="Accessibility and signing">
        <ul className="space-y-2">
          <li><Link href="/dashboard/settings" className="font-medium underline underline-offset-4">Caption text size, contrast and language</Link></li>
          {!isAdmin && <li><Link href="/signs" className="font-medium underline underline-offset-4">My signs: teach the app your own signs</Link></li>}
        </ul>
      </Section>
      <Section id="devices" title="Devices"><SignOutEverywhere /></Section>
      {!isAdmin && <Section id="danger" title="Delete account"><DeleteForm /></Section>}
    </main>
  );
}
