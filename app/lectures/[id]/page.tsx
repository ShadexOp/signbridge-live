import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { prisma } from "@/lib/db";
import { getSession } from "@/lib/session";
import { checkAccess, sanitizeLogForViewer } from "@/lib/transcripts";
import DeleteTranscriptButton from "@/components/DeleteTranscriptButton";
import TranscriptView from "@/components/TranscriptView";
import SaveOffline from "@/components/SaveOffline";
import { EmailTranscriptButton } from "@/components/ClassTools";
import { summarize } from "@/lib/summarize";

type Props = { params: Promise<{ id: string }>; searchParams: Promise<{ flagged?: string }> };

export const metadata: Metadata = { title: "Transcript" };

export default async function LecturePage({ params, searchParams }: Props) {
  const [{ id }, { flagged }] = await Promise.all([params, searchParams]);
  const session = await getSession();
  if (!session) redirect(`/login?next=/lectures/${id}`);

  const access = await checkAccess(id, session);
  if (!access.ok) { if (access.status === 404) notFound(); redirect("/dashboard"); }

  const onlyFlagged = flagged === "1" && session.role === "STUDENT";
  const [room, rawLogs, myFlags] = await Promise.all([
    prisma.classroomSession.findUniqueOrThrow({ where: { id }, include: { host: { select: { name: true } }, notes: { orderBy: { createdAt: "asc" } } } }),
    prisma.transcriptLog.findMany({
      where: { sessionId: id, ...(onlyFlagged && { flags: { some: { userId: session.userId } } }) },
      orderBy: { seq: "asc" },
      select: { id: true, seq: true, text: true, source: true, speaker: true, authorId: true, deletedAt: true, deletedByName: true, deletedByRole: true },
    }),
    prisma.flag.findMany({ where: { userId: session.userId, log: { sessionId: id } }, select: { logId: true } }),
  ]);
  const isHost = room.hostId === session.userId;
  const canSeeDeletedOriginal = isHost || session.role === "ADMIN";
  const logs = rawLogs.map((l) => sanitizeLogForViewer(l, canSeeDeletedOriginal));
  const flaggedIds = new Set(myFlags.map((f) => f.logId));
  const { summary, keyTerms } = summarize(logs.filter((l) => !l.deleted && l.source === "SPEECH").map((l) => l.text));
  const link = "underline underline-offset-4";

  return (
    <main id="main" className="mx-auto max-w-4xl space-y-6 px-4 py-10">
      <header>
        <h1 className="text-2xl font-bold">{room.title}</h1>
        <p className="text-sm text-muted">{room.host.name} · {room.startedAt.toLocaleString()} · {room.status === "LIVE" ? "Live now" : "Ended"}</p>
        <div className="mt-3 flex flex-wrap items-center gap-4">
          {room.status === "LIVE" && <Link href={`/classroom/${id}`} className={link}>Open live classroom</Link>}
          <a href={`/api/transcripts?sessionId=${id}&format=txt`} className={link}>Download TXT</a>
          <a href={`/api/transcripts?sessionId=${id}&format=srt`} className={link}>Download SRT subtitles</a>
          {session.role === "STUDENT" && (onlyFlagged ? <Link href={`/lectures/${id}`} className={link}>Show all lines</Link> : <Link href={`/lectures/${id}?flagged=1`} className={link}>Show only my flagged lines</Link>)}
          {isHost && <DeleteTranscriptButton sessionId={id} />}
        </div>
        <div className="mt-3 flex flex-wrap items-start gap-3">
          <EmailTranscriptButton sessionId={id} />
          <SaveOffline id={id} title={room.title} lines={logs.filter((l) => !l.deleted).map((l) => ({ t: l.text, s: l.source }))} />
        </div>
      </header>

      {(summary.length > 0 || keyTerms.length > 0) && (
        <section aria-labelledby="gist" className="rounded-2xl border border-line bg-surface p-5">
          <h2 id="gist" className="text-xl font-bold">The gist</h2>
          <p className="mb-2 text-sm text-muted">Picked automatically from the captions. It&apos;s a quick glance, not a replacement for the transcript.</p>
          {summary.length > 0 && <ul className="list-disc space-y-1 pl-5">{summary.map((s, i) => <li key={i}>{s}</li>)}</ul>}
          {keyTerms.length > 0 && <p className="mt-3"><span className="font-semibold">Key terms:</span> {keyTerms.join(", ")}</p>}
        </section>
      )}

      <section aria-labelledby="t">
        <h2 id="t" className="sr-only">Transcript</h2>
        <TranscriptView lines={logs.map((l) => ({ ...l, flagged: flaggedIds.has(l.id) }))} hostName={room.host.name} canSeeDeletedOriginal={canSeeDeletedOriginal} />
      </section>

      {room.notes.length > 0 && (
        <section aria-labelledby="n">
          <h2 id="n" className="mb-2 text-xl font-semibold">Lecture notes</h2>
          {room.notes.map((n) => (
            <details key={n.id} className="mb-2 rounded border border-line p-3">
              <summary className="cursor-pointer font-medium">{n.title}</summary>
              <p className="mt-2 whitespace-pre-wrap">{n.content}</p>
            </details>
          ))}
        </section>
      )}
    </main>
  );
}
