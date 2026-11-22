import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { prisma } from "@/lib/db";
import { getSession } from "@/lib/session";
import { PageHeader } from "@/components/ui";

export const metadata: Metadata = { title: "Lecture history" };

export default async function LecturesPage() {
  const session = await getSession();
  if (!session) redirect("/login");

  const select = { id: true, title: true, status: true, startedAt: true, host: { select: { name: true } }, _count: { select: { logs: true } } } as const;
  const rooms = session.role === "ADMIN"
    ? await prisma.classroomSession.findMany({ orderBy: { startedAt: "desc" }, take: 200, select })
    : session.role === "TEACHER"
    ? await prisma.classroomSession.findMany({ where: { hostId: session.userId }, orderBy: { startedAt: "desc" }, select })
    : (await prisma.enrollment.findMany({ where: { userId: session.userId }, orderBy: { joinedAt: "desc" }, select: { session: { select } } })).map((e) => e.session);

  return (
    <main id="main" className="mx-auto max-w-5xl px-4 py-10">
      <PageHeader title="Lecture history">Every lecture you have taken part in. Open one to search it, flag lines and download subtitles.</PageHeader>
      {rooms.length === 0 ? <p>No lectures yet.</p> : (
        <ul className="divide-y divide-line rounded-md border border-line">
          {rooms.map((r) => (
            <li key={r.id} className="flex flex-wrap items-center justify-between gap-2 p-3">
              <div>
                <Link href={`/lectures/${r.id}`} className="font-medium underline">{r.title}</Link>
                <p className="text-sm text-muted">
                  {r.host.name} · {r.startedAt.toLocaleDateString()} · {r._count.logs} caption lines · {r.status === "LIVE" ? "Live now" : r.status === "SCHEDULED" ? "Scheduled" : "Ended"}
                </p>
              </div>
            </li>
          ))}
        </ul>
      )}
    </main>
  );
}
