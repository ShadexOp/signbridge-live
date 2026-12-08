import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { prisma } from "@/lib/db";
import { getSession } from "@/lib/session";
import { CreateClassroomForm, JoinClassroomForm } from "@/components/DashboardForms";
import { PageHeader } from "@/components/ui";

export const metadata: Metadata = { title: "Dashboard" };

export default async function Dashboard({ searchParams }: { searchParams: Promise<{ removed?: string }> }) {
  const [{ removed }, session] = await Promise.all([searchParams, getSession()]);
  if (!session) redirect("/login");
  if (session.role === "ADMIN") redirect("/admin");

  const user = await prisma.user.findUnique({ where: { id: session.userId }, select: { name: true, role: true } });
  if (!user) redirect("/login");
  const isTeacher = user.role === "TEACHER";
  const select = { id: true, title: true, status: true, joinCode: true, startedAt: true, scheduledFor: true } as const;

  const [rooms, stats] = isTeacher
    ? await Promise.all([
        prisma.classroomSession.findMany({ where: { hostId: session.userId }, orderBy: { startedAt: "desc" }, take: 8, select }),
        Promise.all([
          prisma.classroomSession.count({ where: { hostId: session.userId } }),
          prisma.enrollment.count({ where: { session: { hostId: session.userId } } }),
          prisma.transcriptLog.count({ where: { session: { hostId: session.userId } } }),
        ]).then(([a, b, c]) => [["Lectures given", a], ["Students joined", b], ["Caption lines", c]] as const),
      ])
    : await Promise.all([
        prisma.enrollment.findMany({ where: { userId: session.userId }, orderBy: { joinedAt: "desc" }, take: 8, select: { session: { select } } }).then((r) => r.map((e) => e.session)),
        Promise.all([
          prisma.enrollment.count({ where: { userId: session.userId } }),
          prisma.flag.count({ where: { userId: session.userId } }),
        ]).then(([a, b]) => [["Classrooms joined", a], ["Lines flagged", b]] as const),
      ]);

  const live = rooms.filter((r) => r.status === "LIVE");
  const quick = [
    { href: "/learn", label: "Learn signing", note: "Alphabet guide, 3D hands and camera coach" },
    ...(isTeacher ? [] : [{ href: "/signs", label: "My signs", note: "Teach the app whole-word signs" }]),
    { href: "/account", label: "My account", note: "Name, email, password and devices" },
    { href: "/try", label: "Try it out", note: "Test your microphone and camera" },
    { href: "/dashboard/settings", label: "Accessibility", note: "Text size, contrast and language" },
  ];

  return (
    <main id="main" className="mx-auto max-w-6xl px-4 py-10">
      {removed && (
        <p role="status" className="mb-6 rounded-lg border border-bad bg-surface p-3 font-medium text-bad">
          You were removed from that classroom by the teacher.
        </p>
      )}
      <PageHeader title={`Welcome, ${user.name.split(" ")[0]}`}>
        {live.length > 0
          ? <>You have {live.length === 1 ? "a lecture" : `${live.length} lectures`} live right now. <Link href={`/classroom/${live[0].id}`} className="font-semibold text-ink underline underline-offset-4">Open {live[0].title}</Link>.</>
          : isTeacher ? "Start a live session below and share the join code with your class." : "Enter the join code from your teacher to open their classroom."}
      </PageHeader>

      <dl className="mb-12 flex flex-wrap gap-x-12 gap-y-4 border-y border-line py-5">
        {stats.map(([label, value]) => (
          <div key={label}><dd className="font-display text-4xl font-extrabold">{value}</dd><dt className="text-sm text-muted">{label}</dt></div>
        ))}
      </dl>

      <div className="grid gap-12 lg:grid-cols-[minmax(0,26rem)_1fr]">
        <section aria-labelledby="start">
          <h2 id="start" className="mb-4 text-2xl font-bold">{isTeacher ? "Start a lecture" : "Join a lecture"}</h2>
          {isTeacher ? <CreateClassroomForm /> : <JoinClassroomForm />}

          <h2 className="mb-2 mt-12 text-2xl font-bold">Quick links</h2>
          <ul className="divide-y divide-line border-y border-line">
            {quick.map((q) => (
              <li key={q.href}><Link href={q.href} className="block py-3 hover:bg-line/60"><span className="font-semibold">{q.label}</span><span className="block text-sm text-muted">{q.note}</span></Link></li>
            ))}
          </ul>
        </section>

        <section aria-labelledby="recent">
          <h2 id="recent" className="mb-4 text-2xl font-bold">{isTeacher ? "Your recent sessions" : "Classrooms you joined"}</h2>
          {rooms.length === 0 ? (
            <p className="rounded-xl border border-dashed border-line-strong p-8 text-muted">{isTeacher ? "No sessions yet. Start one on the left and it will appear here." : "You haven't joined a classroom yet. Enter a join code on the left."}</p>
          ) : (
            <ul className="divide-y divide-line border-y border-line">
              {rooms.map((r) => (
                <li key={r.id} className="flex flex-wrap items-center justify-between gap-3 py-4">
                  <div>
                    <p className="font-display text-lg font-bold">{r.title}</p>
                    <p className="text-sm text-muted">{r.status === "SCHEDULED" && r.scheduledFor ? `Starts ${r.scheduledFor.toLocaleString([], { dateStyle: "medium", timeStyle: "short" })}` : r.startedAt.toLocaleDateString()}{isTeacher && ` · code ${r.joinCode}`}</p>
                  </div>
                  <div className="flex items-center gap-3">
                    {r.status === "LIVE" && <span className="rounded-full bg-caption px-3 py-0.5 text-sm font-semibold text-on-caption">Live</span>}
                    {r.status === "SCHEDULED" && <span className="rounded-full border border-line-strong px-3 py-0.5 text-sm font-semibold">Scheduled</span>}
                    <Link href={r.status === "ENDED" ? `/lectures/${r.id}` : `/classroom/${r.id}`} className="inline-flex min-h-11 items-center font-medium underline underline-offset-4">
                      {r.status === "LIVE" ? "Open classroom" : r.status === "SCHEDULED" ? "Open waiting room" : "View transcript"}
                    </Link>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </main>
  );
}
