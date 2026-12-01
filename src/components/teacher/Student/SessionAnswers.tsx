"use client";

import { useCallback, useState } from "react";
import { ApiError, apiErrorCode, apiErrorMessage } from "@/lib/api/client";
import type { CheckOption } from "@/lib/api/lessons";
import { studentsApi, type StaffAttempt } from "@/lib/api/students";
import { useLiveQuery } from "@/hooks/useLiveQuery";
import { answerText } from "@/components/teacher/LessonReview/reviewModel";
import { cn } from "@/lib/utils";

/**
 * L67, A TEACHER CORRECTS A MARK (Lydia, 25 Nov: "Build to this spec, drawing
 * after"), on S23's read and the audited write (backend b9142de; T12 /
 * SCRUM-350).
 *
 * The spec, which is all the words here: "The teacher opens the check and
 * sees the child's answer and the mark Nevo gave. They set the mark
 * themselves and write a reason. The reason is required, because the route is
 * audited ... The child sees the corrected mark and not the reason." So each
 * answer in the sitting is listed under the sections, with the mark Nevo gave,
 * the mark now and its reason where a teacher changed it, and "Set the mark".
 *
 * Absence is an instruction: a sitting with no answers, a read that is
 * refused or fails, draws nothing - the panel is the narrative's, and this is
 * an addition to it. Nothing here scores the child or counts their answers.
 */

const MARK = (correct: boolean) => (correct ? "Right" : "Not right");

/** The child's answer in the question's own words - option labels, not values - or null. */
function childAnswer(attempt: StaffAttempt): string | null {
  const { answer } = attempt;
  const plain = (v: unknown) => typeof v === "string" || typeof v === "number" || typeof v === "boolean";
  if (!(plain(answer) || (Array.isArray(answer) && answer.every(plain)))) return null;
  const options = Array.isArray(attempt.question?.options)
    ? (attempt.question.options as CheckOption[])
    : undefined;
  const text = answerText("single_choice", options, answer as string | string[]);
  return text?.trim() ? text : null;
}

/** The sitting's answers, in the order they were given. */
export function SessionAnswers({
  studentId,
  sessionId,
  studentName,
}: {
  studentId: string;
  sessionId: string;
  studentName: string;
}) {
  const run = useCallback(() => studentsApi.sessionAttempts(studentId, sessionId), [studentId, sessionId]);
  const { data, refresh } = useLiveQuery(run, [studentId, sessionId]);
  const attempts = data?.attempts ?? [];
  if (attempts.length === 0) return null;
  const first = studentName.split(" ")[0] || studentName;
  return (
    <section aria-label="Answers">
      <h3 className="mt-5 text-[12.5px] font-semibold tracking-[0.04em] text-nevo-near-black/55 uppercase xl:mt-6 xl:text-[13px]">
        Answers
      </h3>
      <ul className="mt-3 flex list-none flex-col gap-0.5 p-0 xl:mt-3.5">
        {attempts.map((attempt) => (
          <AnswerRow key={attempt.id} attempt={attempt} first={first} studentId={studentId} onSaved={refresh} />
        ))}
      </ul>
    </section>
  );
}

function AnswerRow({
  attempt,
  first,
  studentId,
  onSaved,
}: {
  attempt: StaffAttempt;
  first: string;
  studentId: string;
  onSaved: () => void;
}) {
  const [open, setOpen] = useState(false);
  const [mark, setMark] = useState<boolean | null>(null);
  const [reason, setReason] = useState("");
  const [saving, setSaving] = useState(false);
  const [refused, setRefused] = useState<string | null>(null);

  const prompt = typeof attempt.question?.prompt === "string" ? attempt.question.prompt : null;
  const answer = childAnswer(attempt);
  const override = attempt.latestOverride ?? null;
  // The write's own floor (3 characters): a reason that says nothing is not one.
  const ready = mark !== null && mark !== attempt.correct && reason.trim().length >= 3 && !saving;

  const close = () => {
    setOpen(false);
    setMark(null);
    setReason("");
    setRefused(null);
  };

  const save = async () => {
    if (!ready || mark === null) return;
    setSaving(true);
    setRefused(null);
    try {
      await studentsApi.correctMark(studentId, attempt.id, { correct: mark, reason: reason.trim() });
      close();
      onSaved();
    } catch (err: unknown) {
      const detail = err instanceof ApiError ? err.detail : undefined;
      setRefused(
        (apiErrorCode(detail) === "mark_unchanged" ? apiErrorMessage(detail) : null) ??
          "That didn\u2019t save, and nothing has changed. Try again in a moment.",
      );
    } finally {
      setSaving(false);
    }
  };

  return (
    <li className="border-b border-nevo-near-black/7 py-3 xl:py-3.5">
      {prompt && <p className="text-sm font-semibold text-nevo-near-black xl:text-[14.5px]">{prompt}</p>}
      <dl className="mt-1 text-[13px] leading-[1.5] text-nevo-near-black/70 xl:text-[13.5px]">
        {answer && (
          <div className="flex gap-1.5">
            <dt>{`${first}\u2019s answer:`}</dt>
            <dd className="m-0 text-nevo-near-black">{answer}</dd>
          </div>
        )}
        {attempt.nevoCorrect !== null && (
          <div className="flex gap-1.5">
            <dt>The mark Nevo gave:</dt>
            <dd className="m-0 text-nevo-near-black">{MARK(attempt.nevoCorrect)}</dd>
          </div>
        )}
        {override && (
          <>
            <div className="flex gap-1.5">
              <dt>The mark now:</dt>
              <dd className="m-0 font-semibold text-nevo-near-black">{MARK(override.correctedTo)}</dd>
            </div>
            <div className="flex gap-1.5">
              <dt>{override.correctedByName ? `Reason (${override.correctedByName}):` : "Reason:"}</dt>
              <dd className="m-0 text-nevo-near-black">{override.reason}</dd>
            </div>
          </>
        )}
      </dl>

      {open ? (
        <div className="mt-2.5 rounded-[10px] bg-nevo-cream-elevated p-3.5">
          <fieldset className="m-0 border-0 p-0">
            <legend className="text-[13px] font-semibold text-nevo-near-black">Set the mark</legend>
            <div className="mt-2 flex gap-4">
              {[true, false].map((value) => (
                <label key={String(value)} className="inline-flex cursor-pointer items-center gap-1.5 text-[13.5px] text-nevo-near-black">
                  <input
                    type="radio"
                    name={`mark-${attempt.id}`}
                    checked={mark === value}
                    onChange={() => setMark(value)}
                    className="cursor-pointer accent-nevo-navy"
                  />
                  {MARK(value)}
                </label>
              ))}
            </div>
          </fieldset>
          <label className="mt-3 block text-[13px] font-semibold text-nevo-near-black">
            Reason
            <textarea
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              rows={2}
              maxLength={500}
              required
              className="mt-1.5 block w-full resize-y rounded-[10px] border-[1.5px] border-nevo-near-black/12 bg-nevo-cream px-3 py-2 text-[13.5px] font-normal text-nevo-near-black outline-none focus:border-nevo-navy"
            />
          </label>
          {refused && (
            <p role="alert" className="mt-2 text-[12.5px] font-medium text-nevo-navy">
              {refused}
            </p>
          )}
          <div className="mt-3 flex gap-2">
            <button
              type="button"
              onClick={save}
              disabled={!ready}
              className={cn(
                "inline-flex h-10 items-center rounded-[10px] px-4 text-[13.5px] font-semibold",
                ready
                  ? "cursor-pointer bg-nevo-navy text-nevo-cream transition-[filter] hover:brightness-110"
                  : "cursor-default bg-nevo-navy/16 text-nevo-navy/50",
              )}
            >
              {saving ? "Saving\u2026" : "Save the mark"}
            </button>
            <button
              type="button"
              onClick={close}
              className="inline-flex h-10 cursor-pointer items-center rounded-[10px] border-[1.5px] border-nevo-navy/30 px-4 text-[13.5px] font-semibold text-nevo-navy transition-colors hover:bg-nevo-navy/6"
            >
              Cancel
            </button>
          </div>
        </div>
      ) : (
        <button
          type="button"
          onClick={() => {
            setOpen(true);
            // The other mark first: setting the one it already has changes nothing (409).
            setMark(attempt.correct === null ? null : !attempt.correct);
          }}
          className="mt-1.5 cursor-pointer border-none bg-transparent p-0 text-[13px] font-semibold text-nevo-navy hover:underline"
        >
          Set the mark
        </button>
      )}
    </li>
  );
}
