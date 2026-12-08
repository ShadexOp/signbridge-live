"use client";

import { useRef, useState } from "react";
import { Hand, Users, X } from "lucide-react";
import { removeStudent } from "@/actions/sessions";
import { useClassroomLive } from "@/components/ClassroomLiveProvider";
import ConfirmSubmit from "@/components/ConfirmSubmit";
import { secondaryBtn } from "@/components/ui";

/** Header controls for participant count/presence, student hand-raising, and teacher student removal. */
export default function ParticipantsButton() {
  const {
    sessionId,
    live,
    ended,
    currentUserId,
    isHost,
    isAdmin,
    hostId,
    hostName,
    participants,
    onlineUserIds,
    raisedUserIds,
    toggleHand,
    lowerStudentHand,
    clearAllHands,
  } = useClassroomLive();

  const dialogRef = useRef<HTMLDialogElement>(null);
  const [busyHand, setBusyHand] = useState(false);

  const onlineSet = new Set(onlineUserIds);
  const raisedSet = new Set(raisedUserIds);
  const totalCount = 1 + participants.length; // host + enrolled students
  const onlineCount = (onlineSet.has(hostId) ? 1 : 0) + participants.filter((p) => onlineSet.has(p.id)).length;
  const myHandRaised = raisedSet.has(currentUserId);
  const canRaiseHand = !isHost && !isAdmin && live && !ended;

  async function onToggleHand() {
    setBusyHand(true);
    await toggleHand(!myHandRaised);
    setBusyHand(false);
  }

  return (
    <>
      <div className="flex flex-wrap items-center gap-2">
        {canRaiseHand && (
          <button
            type="button"
            disabled={busyHand}
            onClick={onToggleHand}
            aria-pressed={myHandRaised}
            className={`inline-flex min-h-11 items-center gap-2 rounded-md border px-3 text-sm font-semibold ${
              myHandRaised ? "border-primary bg-primary text-on-primary" : "border-line-strong bg-surface text-ink hover:bg-line"
            }`}
          >
            <Hand aria-hidden className="h-4 w-4" />
            {myHandRaised ? "Lower hand" : "Raise hand"}
          </button>
        )}

        <button
          type="button"
          onClick={() => dialogRef.current?.showModal()}
          className={secondaryBtn}
          aria-label={`Participants: ${totalCount} in class, ${onlineCount} online${raisedUserIds.length ? `, ${raisedUserIds.length} hands raised` : ""}`}
        >
          <Users aria-hidden className="h-4 w-4" />
          <span>Participants ({totalCount})</span>
          {live && !ended && (
            <span className="rounded-full bg-line px-2 py-0.5 text-xs font-medium">{onlineCount} online</span>
          )}
          {raisedUserIds.length > 0 && (
            <span className="inline-flex items-center gap-1 rounded-full bg-caption px-2 py-0.5 text-xs font-semibold text-on-caption">
              <Hand aria-hidden className="h-3 w-3" />
              {raisedUserIds.length}
            </span>
          )}
        </button>
      </div>

      <dialog
        ref={dialogRef}
        aria-labelledby="participants-title"
        className="m-auto w-[min(92vw,32rem)] rounded-2xl border border-line-strong bg-surface p-6 text-ink backdrop:bg-black/50"
      >
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 id="participants-title" className="text-xl font-bold">Participants ({totalCount})</h2>
            <p className="text-sm text-muted">
              1 teacher · {participants.length} {participants.length === 1 ? "student" : "students"}
              {live && !ended ? ` · ${onlineCount} connected now` : ""}
            </p>
          </div>
          <button
            type="button"
            onClick={() => dialogRef.current?.close()}
            aria-label="Close participants list"
            className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-md border border-line hover:bg-line"
          >
            <X aria-hidden className="h-4 w-4" />
          </button>
        </div>

        {isHost && raisedUserIds.length > 0 && (
          <div className="mt-3 flex items-center justify-between rounded-lg border border-line-strong bg-paper px-3 py-2 text-sm">
            <span className="font-medium">{raisedUserIds.length} {raisedUserIds.length === 1 ? "student has" : "students have"} a hand raised</span>
            <button type="button" onClick={() => void clearAllHands()} className="font-semibold underline underline-offset-4">
              Lower all
            </button>
          </div>
        )}

        <div className="mt-4 max-h-80 space-y-4 overflow-y-auto">
          <div>
            <h3 className="text-xs font-semibold uppercase tracking-wide text-muted">Teacher</h3>
            <div className="mt-1 flex items-center justify-between rounded-lg border border-line px-3 py-2">
              <span className="font-medium">{hostName}</span>
              <span className={`inline-flex items-center gap-1.5 text-xs font-medium ${onlineSet.has(hostId) ? "text-good" : "text-muted"}`}>
                <span aria-hidden className={`h-2 w-2 rounded-full ${onlineSet.has(hostId) ? "bg-good" : "bg-line-strong"}`} />
                {onlineSet.has(hostId) ? "Online" : "Offline"}
              </span>
            </div>
          </div>

          <div>
            <h3 className="text-xs font-semibold uppercase tracking-wide text-muted">Students ({participants.length})</h3>
            {participants.length === 0 ? (
              <p className="mt-2 text-sm text-muted">No students have joined yet. Share the join code.</p>
            ) : (
              <ul className="mt-1 divide-y divide-line rounded-lg border border-line">
                {participants.map((p) => {
                  const isOnline = onlineSet.has(p.id);
                  const hasHand = raisedSet.has(p.id);
                  return (
                    <li key={p.id} className="flex flex-wrap items-center justify-between gap-2 px-3 py-2">
                      <div>
                        <p className="font-medium">
                          {p.name}
                          {p.id === currentUserId && <span className="ml-1.5 text-xs text-muted">(you)</span>}
                        </p>
                        <div className="flex flex-wrap items-center gap-2 text-xs text-muted">
                          <span className={`inline-flex items-center gap-1 ${isOnline ? "text-good" : ""}`}>
                            <span aria-hidden className={`h-2 w-2 rounded-full ${isOnline ? "bg-good" : "bg-line-strong"}`} />
                            {isOnline ? "Present" : "Away"}
                          </span>
                          <span>· joined {new Date(p.joinedAt).toLocaleDateString()}</span>
                          {hasHand && (
                            <span className="inline-flex items-center gap-1 rounded bg-caption px-1.5 py-0.5 font-semibold text-on-caption">
                              <Hand aria-hidden className="h-3 w-3" />Hand raised
                            </span>
                          )}
                        </div>
                      </div>

                      {isHost && (
                        <div className="flex items-center gap-2">
                          {hasHand && (
                            <button
                              type="button"
                              onClick={() => void lowerStudentHand(p.id)}
                              className="min-h-11 px-2 text-xs font-medium underline underline-offset-4"
                            >
                              Lower hand
                            </button>
                          )}
                          <form action={removeStudent}>
                            <input type="hidden" name="sessionId" value={sessionId} />
                            <input type="hidden" name="userId" value={p.id} />
                            <ConfirmSubmit
                              message={`Remove ${p.name} from this class?`}
                              className="min-h-11 px-2 text-sm text-bad underline underline-offset-4"
                            >
                              Remove<span className="sr-only"> {p.name}</span>
                            </ConfirmSubmit>
                          </form>
                        </div>
                      )}
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        </div>
      </dialog>
    </>
  );
}
