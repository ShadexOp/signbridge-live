import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { prisma } from "@/lib/db";
import { getSession } from "@/lib/session";
import CustomSignsApp from "@/components/CustomSignsApp";
import { PageHeader } from "@/components/ui";

export const metadata: Metadata = { title: "My signs" };

export default async function SignsPage() {
  const session = await getSession();
  if (!session) redirect("/login?next=/signs");
  const signs = await prisma.customSign.findMany({ where: { userId: session.userId }, orderBy: { createdAt: "asc" }, select: { id: true, word: true, samples: true } });

  return (
    <main id="main" className="mx-auto max-w-6xl px-4 py-10">
      <PageHeader title="My signs">
        The alphabet is built in, but whole-word signs depend on movement and differ between people and communities. Teach the app yours:
        record a sign a few times and it will recognise that word in the camera, including in live classes.
      </PageHeader>
      <CustomSignsApp initial={signs} />
      <section className="mt-14 max-w-3xl border-t border-line pt-8" aria-labelledby="tips">
        <h2 id="tips" className="text-2xl font-bold">For best results</h2>
        <ul className="mt-3 list-disc space-y-1 pl-5 text-muted">
          <li>Use good light and keep one hand in view. Start with a hand in view and finish by lowering it.</li>
          <li>Teach it the way you really sign: speed and position vary from person to person, so these signs work best for the person who taught them.</li>
          <li>Pick signs that look different from each other. If two signs are too alike, the app stays silent rather than guess.</li>
          <li>More samples help. If a sign isn&apos;t recognised, record it again a few more times.</li>
        </ul>
      </section>
    </main>
  );
}
