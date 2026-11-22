import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { prisma } from "@/lib/db";
import { getSession } from "@/lib/session";
import { PageHeader } from "@/components/ui";
import SettingsForm from "@/components/SettingsForm";

export const metadata: Metadata = { title: "Accessibility settings" };

export default async function SettingsPage() {
  const session = await getSession();
  if (!session) redirect("/login");
  if (session.role === "ADMIN") redirect("/admin");
  const user = await prisma.user.findUnique({ where: { id: session.userId }, select: { highContrast: true, fontScale: true, preferredLang: true } });
  if (!user) redirect("/login");

  return (
    <main id="main" className="mx-auto max-w-4xl px-4 py-10">
      <PageHeader title="Accessibility settings">Choose how captions look and which language you speak. These follow you into every classroom.</PageHeader>
      <SettingsForm {...user} />
    </main>
  );
}
