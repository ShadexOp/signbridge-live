import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { prisma } from "@/lib/db";
import { getSession } from "@/lib/session";
import { redisEnabled } from "@/lib/redis";
import { deleteSession, deleteUser, endSessionAsAdmin, setUserRole } from "@/actions/admin";
import ConfirmSubmit from "@/components/ConfirmSubmit";
import { secondaryBtn } from "@/components/ui";

export const metadata: Metadata = { title: "Admin panel" };

const danger = `${secondaryBtn} text-bad`;
const th = "px-3 py-2 text-left text-sm font-semibold";
const td = "px-3 py-2 align-middle";
const table = "w-full min-w-[40rem] divide-y divide-line";
const wrap = "overflow-x-auto rounded-md border border-line";

export default async function AdminPage() {
  const session = await getSession();
  if (!session) redirect("/login?next=/admin");
  const me = await prisma.user.findUnique({ where: { id: session.userId }, select: { id: true, role: true } });
  if (!me || me.role !== "ADMIN") redirect("/dashboard");

  const [activity, users, sessions, counts] = await Promise.all([
    prisma.auditLog.findMany({ orderBy: { createdAt: "desc" }, take: 50, select: { id: true, createdAt: true, actorName: true, action: true, target: true, detail: true } }),
    prisma.user.findMany({ orderBy: { createdAt: "desc" }, take: 200, select: { id: true, name: true, email: true, role: true, createdAt: true } }),
    prisma.classroomSession.findMany({
      orderBy: { startedAt: "desc" }, take: 100,
      select: { id: true, title: true, status: true, joinCode: true, startedAt: true, host: { select: { name: true } }, _count: { select: { logs: true, enrollments: true } } },
    }),
    Promise.all([
      prisma.user.count(), prisma.user.count({ where: { role: "TEACHER" } }), prisma.user.count({ where: { role: "STUDENT" } }),
      prisma.classroomSession.count({ where: { status: "LIVE" } }), prisma.transcriptLog.count(),
    ]),
  ]);
  const [total, teachers, students, live, lines] = counts;
  const stats = [["Users", total], ["Teachers", teachers], ["Students", students], ["Live sessions", live], ["Caption lines", lines]] as const;

  return (
    <main id="main" className="mx-auto max-w-6xl space-y-10 px-4 py-10">
      <h1 className="text-2xl font-bold">Admin panel</h1>

      <section aria-labelledby="overview">
        <h2 id="overview" className="sr-only">Overview</h2>
        <dl className="grid grid-cols-2 gap-3 sm:grid-cols-5">
          {stats.map(([label, value]) => (
            <div key={label} className="rounded-md border border-line p-3">
              <dt className="text-sm text-muted">{label}</dt>
              <dd className="text-2xl font-bold">{value}</dd>
            </div>
          ))}
        </dl>
        <p className="mt-3 text-sm text-muted">
          Live caption sync: <strong>{redisEnabled() ? "Redis" : "in-memory (single server)"}</strong> · Whisper speech engine:{" "}
          <strong>{process.env.WHISPER_URL ? "configured" : "not configured"}</strong>
        </p>
      </section>

      <section aria-labelledby="activity">
        <h2 id="activity" className="mb-3 text-xl font-semibold">Recent activity</h2>
        {activity.length === 0 ? <p className="text-muted">Nothing recorded yet.</p> : (
          <div className={wrap} tabIndex={0} role="region" aria-labelledby="activity">
            <table className={table}>
              <caption className="sr-only">The 50 most recent account and admin events</caption>
              <thead><tr><th scope="col" className={th}>When</th><th scope="col" className={th}>Who</th><th scope="col" className={th}>What</th><th scope="col" className={th}>Detail</th></tr></thead>
              <tbody className="divide-y divide-line">
                {activity.map((a) => (
                  <tr key={a.id}>
                    <td className={`${td} whitespace-nowrap text-sm`}>{a.createdAt.toLocaleString()}</td>
                    <td className={td}>{a.actorName ?? <span className="text-muted">anonymous</span>}</td>
                    <td className={td}><code className="text-sm">{a.action}</code></td>
                    <td className={`${td} text-sm text-muted`}>{[a.target, a.detail].filter(Boolean).join(" · ")}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <section aria-labelledby="users">
        <h2 id="users" className="mb-3 text-xl font-semibold">Users</h2>
        <div className={wrap} tabIndex={0} role="region" aria-labelledby="users">
          <table className={table}>
            <caption className="sr-only">All user accounts</caption>
            <thead><tr><th scope="col" className={th}>Name</th><th scope="col" className={th}>Email / username</th><th scope="col" className={th}>Joined</th><th scope="col" className={th}>Role</th><th scope="col" className={th}>Actions</th></tr></thead>
            <tbody className="divide-y divide-line">
              {users.map((u) => {
                const isMe = u.id === me.id;
                return (
                  <tr key={u.id}>
                    <td className={td}>{u.name}{isMe && " (you)"}</td>
                    <td className={td}>{u.email}</td>
                    <td className={td}>{u.createdAt.toLocaleDateString()}</td>
                    <td className={td}>
                      {isMe ? "Admin" : (
                        <form action={setUserRole} className="flex items-center gap-2">
                          <input type="hidden" name="userId" value={u.id} />
                          <label className="sr-only" htmlFor={`role-${u.id}`}>Role for {u.name}</label>
                          <select id={`role-${u.id}`} name="role" defaultValue={u.role} className="min-h-11 rounded border border-line-strong bg-transparent px-2">
                            <option value="STUDENT">Student</option><option value="TEACHER">Teacher</option><option value="ADMIN">Admin</option>
                          </select>
                          <button className={secondaryBtn}>Save</button>
                        </form>
                      )}
                    </td>
                    <td className={td}>
                      {!isMe && (
                        <form action={deleteUser}>
                          <input type="hidden" name="userId" value={u.id} />
                          <ConfirmSubmit message={`Delete ${u.name}? Their sessions, notes and flags are deleted too.`} className={danger}>Delete<span className="sr-only"> {u.name}</span></ConfirmSubmit>
                        </form>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>

      <section aria-labelledby="sessions">
        <h2 id="sessions" className="mb-3 text-xl font-semibold">Classroom sessions</h2>
        {sessions.length === 0 ? <p>No sessions yet.</p> : (
          <div className={wrap} tabIndex={0} role="region" aria-labelledby="sessions">
            <table className={table}>
              <caption className="sr-only">All classroom sessions</caption>
              <thead><tr><th scope="col" className={th}>Title</th><th scope="col" className={th}>Host</th><th scope="col" className={th}>Status</th><th scope="col" className={th}>Lines / students</th><th scope="col" className={th}>Actions</th></tr></thead>
              <tbody className="divide-y divide-line">
                {sessions.map((s) => (
                  <tr key={s.id}>
                    <td className={td}><Link href={`/lectures/${s.id}`} className="underline">{s.title}</Link><div className="text-sm text-muted">{s.startedAt.toLocaleString()} · code {s.joinCode}</div></td>
                    <td className={td}>{s.host.name}</td>
                    <td className={td}>{s.status === "LIVE" ? "Live" : s.status === "SCHEDULED" ? "Scheduled" : "Ended"}</td>
                    <td className={td}>{s._count.logs} / {s._count.enrollments}</td>
                    <td className={td}>
                      <div className="flex flex-wrap gap-2">
                        {(s.status === "LIVE" || s.status === "SCHEDULED") && (
                          <form action={endSessionAsAdmin}><input type="hidden" name="sessionId" value={s.id} /><button className={secondaryBtn}>End<span className="sr-only"> {s.title}</span></button></form>
                        )}
                        <form action={deleteSession}>
                          <input type="hidden" name="sessionId" value={s.id} />
                          <ConfirmSubmit message={`Delete "${s.title}" and its whole transcript?`} className={danger}>Delete<span className="sr-only"> {s.title}</span></ConfirmSubmit>
                        </form>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </main>
  );
}
