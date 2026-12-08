import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { prisma } from "@/lib/db";
import { getSession } from "@/lib/session";
import { checkAccess, sanitizeLogForViewer } from "@/lib/transcripts";
import { getCameraState, isCameraLive } from "@/lib/classroomState";
import { isId } from "@/lib/ids";
import { summarize } from "@/lib/summarize";
import { endClassroom, leaveClassroom, regenerateJoinCode, removeStudent, startClassroom } from "@/actions/sessions";
import ClassroomLiveProvider from "@/components/ClassroomLiveProvider";
import ParticipantsButton from "@/components/ParticipantsButton";
import TeacherCamera from "@/components/TeacherCamera";
import SpeechCaptions from "@/components/SpeechCaptions";
import LiveCaptionFeed from "@/components/LiveCaptionFeed";
import SignTranslator from "@/components/SignTranslator";
import NotesForm from "@/components/NotesForm";
import AskQuestion from "@/components/AskQuestion";
import ConfirmSubmit from "@/components/ConfirmSubmit";
import { AutoRefresh, EmailTranscriptButton, RenameForm } from "@/components/ClassTools";
import { primaryBtn, secondaryBtn } from "@/components/ui";

type Props = { params: Promise<{ id: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { id } = await params;
  const room = isId(id) ? await prisma.classroomSession.findUnique({ where: { id }, select: { title: true } }) : null;
  return { title: room ? `${room.title} · Live` : "Classroom" };
}

export default async function ClassroomPage({ params }: Props) {
  const { id } = await params;

  // The proxy already requires a sign-in; we check again because we need the identity here anyway.
  const session = await getSession();
  if (!session) redirect(`/login?next=/classroom/${id}`);

  const access = await checkAccess(id, session);
  if (!access.ok) {
    if (access.status === 404) notFound();
    redirect("/dashboard"); // not joined yet: send them to the join form
  }

  const [user, room] = await Promise.all([
    prisma.user.findUnique({ where: { id: session.userId }, select: { id: true, role: true, highContrast: true, fontScale: true, preferredLang: true } }),
    prisma.classroomSession.findUnique({
      where: { id },
      include: {
        host: { select: { name: true } },
        notes: { orderBy: { createdAt: "desc" }, select: { id: true, title: true, content: true } },
        enrollments: { orderBy: { joinedAt: "asc" }, select: { joinedAt: true, user: { select: { id: true, name: true } } } },
      },
    }),
  ]);
  if (!user || !room) notFound();

  const isHost = user.role === "TEACHER" && room.hostId === user.id;
  const isStudent = user.role === "STUDENT";
  const isLive = room.status === "LIVE";
  const isScheduled = room.status === "SCHEDULED";
  const canSeeDeletedOriginal = isHost || user.role === "ADMIN";

  const [customSigns, rawHistory, myFlags, mine] = await Promise.all([
    prisma.customSign.findMany({ where: { userId: user.id }, select: { word: true, samples: true } }),
    prisma.transcriptLog.findMany({
      where: { sessionId: id },
      orderBy: { seq: "asc" },
      take: 300,
      select: { id: true, seq: true, text: true, source: true, speaker: true, authorId: true, deletedAt: true, deletedByName: true, deletedByRole: true },
    }),
    prisma.flag.findMany({ where: { userId: user.id, log: { sessionId: id } }, select: { logId: true } }),
    isStudent ? prisma.enrollment.findUnique({ where: { userId_sessionId: { userId: user.id, sessionId: id } }, select: { lastSeenSeq: true } }) : null,
  ]);
  const history = rawHistory.map((row) => sanitizeLogForViewer(row, canSeeDeletedOriginal));

  // "While you were away": everything after the last line this student saw.
  const lastSeen = mine?.lastSeenSeq ?? 0;
  const missed = isStudent ? history.filter((l) => !l.deleted && l.seq > lastSeen) : [];
  const catchUp = missed.length >= 3 ? { lines: missed, joinedLate: lastSeen === 0, ...summarize(missed.filter((l) => l.source === "SPEECH").map((l) => l.text), { maxSentences: 3, maxTerms: 6 }) } : null;

  const display = { fontScale: user.fontScale, highContrast: user.highContrast };
  const when = room.scheduledFor?.toLocaleString([], { dateStyle: "full", timeStyle: "short" });
  const dtAttr = room.scheduledFor?.toISOString();
  const initialParticipants = room.enrollments.map((e) => ({ id: e.user.id, name: e.user.name, joinedAt: e.joinedAt.toISOString() }));
  const initialCamera = isLive ? getCameraState(room.id) : { active: false };
  const initialCameraLive = isLive ? isCameraLive(room.id) : false;

  return (
    <ClassroomLiveProvider
      sessionId={room.id}
      live={isLive}
      currentUserId={user.id}
      isHost={isHost}
      isAdmin={user.role === "ADMIN"}
      canSeeDeletedOriginal={canSeeDeletedOriginal}
      hostId={room.hostId}
      hostName={room.host.name}
      initialLogs={history}
      initialParticipants={initialParticipants}
      initialCamera={initialCamera}
      initialCameraLive={initialCameraLive}
    >
    <main id="main" data-contrast={user.highContrast ? "high" : "normal"} className="mx-auto grid max-w-7xl gap-6 p-4 lg:grid-cols-[2fr_1fr]">
      <header className="flex flex-wrap items-start justify-between gap-3 lg:col-span-2">
        <div>
          <h1 className="text-2xl font-bold">{room.title}</h1>
          <p className="text-sm text-muted">
            Hosted by {room.host.name} ·{" "}
            <span className={isLive ? "font-semibold text-good" : ""}>{isLive ? "Live now" : isScheduled ? "Scheduled" : "Session ended"}</span>
            {" "}· Join code <code className="rounded bg-line px-1">{room.joinCode}</code>
          </p>
        </div>
        <div className="flex flex-wrap items-start gap-2">
          <ParticipantsButton />
          {!isLive && !isScheduled && <EmailTranscriptButton sessionId={room.id} />}
          {isHost && (isLive || isScheduled) && (
            <form action={endClassroom}>
              <input type="hidden" name="sessionId" value={room.id} />
              <ConfirmSubmit message={isLive ? "End this session for everyone?" : "Cancel this scheduled lecture?"} className={secondaryBtn}>{isLive ? "End session" : "Cancel lecture"}</ConfirmSubmit>
            </form>
          )}
          {isStudent && (isLive || isScheduled) && (
            <form action={leaveClassroom}>
              <input type="hidden" name="sessionId" value={room.id} />
              <ConfirmSubmit message="Leave this classroom? You can rejoin with the code." className={secondaryBtn}>Leave class</ConfirmSubmit>
            </form>
          )}
          {!isLive && !isScheduled && (
            <Link href="/dashboard" className={secondaryBtn}>Back to dashboard</Link>
          )}
        </div>
      </header>

      {!isLive && !isScheduled && (
        <section role="status" className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-line-strong bg-surface p-4 lg:col-span-2">
          <p className="font-medium">This session has ended. Live captions and sign recognition are closed.</p>
          <div className="flex flex-wrap gap-3">
            <Link href={`/lectures/${room.id}`} className={primaryBtn}>View summary &amp; transcript</Link>
          </div>
        </section>
      )}

      {isScheduled && (
        <section aria-labelledby="waiting" className="rounded-2xl border border-line-strong bg-surface p-6 lg:col-span-2">
          <h2 id="waiting" className="text-xl font-bold">{isHost ? "This lecture is scheduled" : "Waiting for the lecture to start"}</h2>
          <p className="mt-1 text-lg">Starts <time dateTime={dtAttr}>{when}</time>. {room.enrollments.length} {room.enrollments.length === 1 ? "student has" : "students have"} joined so far.</p>
          {isHost ? (
            <form action={startClassroom} className="mt-4"><input type="hidden" name="sessionId" value={room.id} /><button className={primaryBtn}>Start the lecture now</button></form>
          ) : (
            <p className="mt-2 text-muted">You&apos;re in. This page checks every few seconds and opens the captions when your teacher starts. You&apos;ll also get an email reminder shortly before.</p>
          )}
          {!isHost && <AutoRefresh seconds={10} />}
        </section>
      )}

      {catchUp && (
        <details open={catchUp.joinedLate || catchUp.lines.length >= 10} className="rounded-2xl border border-line-strong bg-surface p-4 lg:col-span-2">
          <summary className="cursor-pointer font-display text-lg font-bold">{catchUp.joinedLate ? "You joined after the start" : "While you were away"}: {catchUp.lines.length} caption lines</summary>
          {catchUp.summary.length > 0 && (
            <div className="mt-3">
              <h2 className="text-sm font-semibold">The gist</h2>
              <ul className="mt-1 list-disc space-y-1 pl-5">{catchUp.summary.map((s, i) => <li key={i}>{s}</li>)}</ul>
              {catchUp.keyTerms.length > 0 && <p className="mt-2 text-sm text-muted">Key terms: {catchUp.keyTerms.join(", ")}</p>}
            </div>
          )}
          <h2 className="mt-4 text-sm font-semibold">What was said</h2>
          <ol className="mt-1 max-h-56 space-y-1 overflow-y-auto">{catchUp.lines.slice(-30).map((l) => <li key={l.id} className="list-none">{l.source !== "SPEECH" && <span className="mr-1 rounded border border-current px-1 text-xs">{l.source === "SIGN" ? "Sign" : "Question"}</span>}{l.text}</li>)}</ol>
        </details>
      )}

      {!isScheduled && (
        <section aria-labelledby="captions-heading" className="space-y-4">
          <h2 id="captions-heading" className="sr-only">Live captions</h2>
          {user.role !== "ADMIN" && isLive && <SpeechCaptions sessionId={room.id} initialLang={user.preferredLang} whisperEnabled={!!process.env.WHISPER_URL} {...display} />}
          {user.role !== "ADMIN" && <AskQuestion sessionId={room.id} enabled={isLive} isHost={isHost} />}
          <LiveCaptionFeed
            sessionId={room.id} initialFlagged={myFlags.map((f) => f.logId)}
            canFlag={isStudent} reportSeen={isStudent} hostName={room.host.name} translateAvailable={!!process.env.TRANSLATE_URL} live={isLive} {...display}
          />
        </section>
      )}

      <aside className={`space-y-6 ${isScheduled ? "lg:col-span-2" : ""}`}>
        {!isScheduled && <TeacherCamera highContrast={user.highContrast} />}
        {!isScheduled && (
          <section aria-labelledby="sign-heading" className="space-y-3">
            <h2 id="sign-heading" className="text-lg font-semibold">Sign recognition</h2>
            <SignTranslator sessionId={room.id} customSigns={customSigns} enabled={isLive && user.role !== "ADMIN"} {...display} />
          </section>
        )}

        <section aria-labelledby="notes-heading" className="space-y-3">
          <h2 id="notes-heading" className="text-lg font-semibold">Lecture notes</h2>
          {room.notes.length === 0 && <p className="text-sm">No notes have been shared yet.</p>}
          {room.notes.map((n) => (
            <details key={n.id} className="rounded border border-line p-3">
              <summary className="cursor-pointer font-medium">{n.title}</summary>
              <p className="mt-2 whitespace-pre-wrap text-sm">{n.content}</p>
            </details>
          ))}
          {isHost && <NotesForm sessionId={room.id} />}
        </section>

        {isHost && (
          <section aria-labelledby="manage-heading" className="space-y-4 rounded-2xl border border-line p-4">
            <h2 id="manage-heading" className="text-lg font-semibold">Manage class</h2>
            <RenameForm sessionId={room.id} title={room.title} />
            <form action={regenerateJoinCode} className="space-y-1">
              <input type="hidden" name="sessionId" value={room.id} />
              <p className="text-sm">Join code: <strong className="font-display text-lg tracking-widest">{room.joinCode}</strong></p>
              <ConfirmSubmit message="Make a new join code? Students already in the class stay in." className={secondaryBtn}>Make a new code</ConfirmSubmit>
            </form>
            <div>
              <h3 className="text-sm font-semibold">Students ({room.enrollments.length})</h3>
              {room.enrollments.length === 0 ? <p className="text-sm text-muted">Nobody has joined yet. Share the code.</p> : (
                <ul className="mt-1 divide-y divide-line">
                  {room.enrollments.map((e) => (
                    <li key={e.user.id} className="flex items-center justify-between gap-2 py-1.5">
                      <span>{e.user.name}<span className="ml-2 text-xs text-muted">joined {e.joinedAt.toLocaleDateString()}</span></span>
                      <form action={removeStudent}>
                        <input type="hidden" name="sessionId" value={room.id} /><input type="hidden" name="userId" value={e.user.id} />
                        <ConfirmSubmit message={`Remove ${e.user.name} from this class?`} className="min-h-11 px-2 text-sm text-bad underline underline-offset-4">Remove<span className="sr-only"> {e.user.name}</span></ConfirmSubmit>
                      </form>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </section>
        )}
      </aside>
    </main>
    </ClassroomLiveProvider>
  );
}
