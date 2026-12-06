"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { ReadFailed } from "../ReadFailed";
import { NoAccess, failureKind } from "../NoAccess";
import { Avatar, CARD } from "./primitives";
import {
  onboardingApi,
  type ClassMergeProposal,
  type DerivedClass,
  type OnboardingState,
  type RejectedRow,
} from "@/lib/api/onboarding";
import { ApiError, apiErrorCode, apiErrorMessage } from "@/lib/api/client";
import { cn } from "@/lib/utils";
import { useSetupGate } from "@/hooks";
import { useStillHere } from "@/hooks/useStillHere";
import {
  countCsvRows,
  foundCounts,
  hasStaged,
  mayConfirm,
  mergeSpellings,
  mergesLeftLine,
  openMerges,
  rejectedCsv,
  templateColumns,
  toFixLabel,
} from "./rosterImport";
import { saveFile } from "./saveFile";

/**
 * D24 OB-01 "Add your roster" and OB-02 "What Nevo found".
 *
 * A PERMANENT CONSOLE SCREEN, not a wizard step. The frame says so plainly:
 * *"The same screen a school returns to later to add students mid-term."* So
 * it lives at its own route and reads its state on mount rather than being
 * handed anything.
 *
 * TWO FILES, INDEPENDENTLY, IN ANY ORDER. *"Upload either file first -
 * whichever arrives first sets the class list."* Each upload is its own call
 * and returns the whole `OnboardingState`, which is what makes the screen
 * resumable: nothing is remembered between uploads, it is re-read from the
 * answer.
 *
 * NOTHING IS CREATED UNTIL CONFIRM. Backend's own words on the import route:
 * *"Read a file and propose what is in it. Nothing is created here."* That is
 * the promise OB-01's last line makes to the school, and it is the server's to
 * keep - this screen just does not pretend otherwise.
 *
 * NEVER RED, AND NEVER A COUNT ALONE. *"Every rejection names the row, the
 * value, the reason and the fix. No error is only a count. Nothing here is red
 * or urgent - the number states the position and leaves it."*
 *
 * EXPECTED COLUMNS ARE THE SERVER'S TEMPLATE, READ. OB-01 shows them before
 * upload, and they are the one thing here that must not be guessed: a school
 * that reformats four hundred rows to a header we invented gets four hundred
 * rejections. The frame's own list was wrong once ("Full name", "Class(es)"),
 * and the columns have changed twice since. So the console holds none: each
 * panel's template (`onboardingApi.template`) has a header row the server
 * generates from the parser's own columns; that row is what the panel shows,
 * and the same file is "Download the … template". A template that cannot be
 * read shows no list - never a remembered one.
 *
 * ============================================================================
 * "TEACHERS FOUND" (D24): each teacher's name and initials, and nothing more.
 * Lydia and design, 14 Oct: "The administrator is confirming that the right
 * people were found, and names do that." `teacherDetailsFound` carries each
 * teacher's classes too; they are not drawn. D24's edit pencil is not drawn
 * either: no route edits a found teacher.
 */

type Phase = "loading" | "ready" | "failed" | "denied";
type Kind = "teacher" | "student";

/** A template as fetched: the bytes to save, and the headings read off them. */
interface Template {
  blob: Blob;
  columns: string[] | null;
}

const KINDS: {
  kind: Kind;
  title: string;
  sub: string;
  template: "students" | "teachers";
  /** D24's "Download the {tmpl} template". */
  tmpl: string;
  /** The server's own name for the file. */
  file: string;
}[] = [
  /*
   * D24 OB-01's two panels, in its order and by its names (backlog 36):
   * "Teacher file", then "Student file". They read "Students" then "Staff".
   */
  {
    kind: "teacher",
    title: "Teacher file",
    sub: "One row per member of staff, with the classes they teach.",
    template: "teachers",
    tmpl: "teacher",
    file: "nevo-teacher-import.csv",
  },
  {
    kind: "student",
    title: "Student file",
    sub: "One row per student, with the class they are in.",
    template: "students",
    tmpl: "student",
    file: "nevo-student-roster.csv",
  },
];


export function RosterImportView() {
  const [phase, setPhase] = useState<Phase>("loading");
  const [state, setState] = useState<OnboardingState | null>(null);
  /** Which kind is in flight, so only that panel shows a busy state. */
  const [uploading, setUploading] = useState<Kind | null>(null);
  /**
   * Which upload failed, and the server's reason when it gave one.
   *
   * THE REASON IS THE WHOLE POINT. Two refusals are not transient, and "try
   * again" is a lie for both: a file missing a required column (400
   * `missing_columns`, naming what is absent) and a school that is already
   * running (409 - *"Add people from the admin console instead."*). Retrying
   * either gets the same answer, so the server's sentence is shown instead.
   */
  const [uploadFailed, setUploadFailed] = useState<{
    kind: Kind;
    reason: string | null;
  } | null>(null);
  const [confirming, setConfirming] = useState(false);
  const [confirmFailed, setConfirmFailed] = useState(false);
  /*
   * OB-02's class questions. Each answer is sent as it is given: a yes folds
   * the students together and a no is remembered, and nothing undoes either,
   * so there is no draft to hold. What was answered this visit is kept to say
   * what became of it; the server's state is what the screen counts.
   */
  const [deciding, setDeciding] = useState<string | null>(null);
  const [decideFailed, setDecideFailed] = useState<{ key: string; reason: string | null } | null>(
    null,
  );
  const [answered, setAnswered] = useState<{ proposal: ClassMergeProposal; merge: boolean }[]>(
    [],
  );
  /** OB-02 is a step forward from OB-01, not a different screen. */
  const [showFound, setShowFound] = useState(false);
  /** The class being renamed or dropped (its `normalisedName`), while it saves. */
  const [correcting, setCorrecting] = useState<string | null>(null);
  const [correctFailed, setCorrectFailed] = useState<{ key: string; reason: string | null } | null>(
    null,
  );
  /*
   * Every successful write moves the school along the setup spine the
   * dashboard draws from the gate's copy of this same read. Without a refresh
   * the Overview would still say "Upload your staff" after the staff were in.
   */
  const { refresh: refreshGate } = useSetupGate();
  const mounted = useStillHere(); // A read that answers after this has gone sets nothing (check 21).

  /*
   * Both templates, read once the upload panels are what this screen shows -
   * an active or confirmed school sees no panels, so it fetches nothing.
   */
  const [templates, setTemplates] = useState<Partial<Record<Kind, Template>>>({});
  /** The file each panel took this visit - see `upload`. The stored one comes first. */
  const [attached, setAttached] = useState<
    Partial<Record<Kind, { name: string; rows: number | null }>>
  >({});
  const showsPanels =
    phase === "ready" &&
    state !== null &&
    state.stage !== "activated" &&
    state.stage !== "confirmed" &&
    state.stage !== "awaiting_payment";
  useEffect(() => {
    if (!showsPanels) return;
    let live = true;
    for (const k of KINDS) {
      onboardingApi
        .template(k.template)
        .then(async (blob) => {
          const columns = templateColumns(await blob.text());
          if (live) setTemplates((t) => ({ ...t, [k.kind]: { blob, columns } }));
        })
        // Absent, not remembered: no list, and the link fetches it again.
        .catch(() => {});
    }
    return () => {
      live = false;
    };
  }, [showsPanels]);

  const load = useCallback(() => {
    onboardingApi
      .get()
      .then((s) => {
        if (!mounted.current) return;
        setState(s);
        setPhase("ready");
      })
      // A 403 is this admin's scope, not a failure: no retry can grant it.
      .catch((err) => {
        if (mounted.current) setPhase(failureKind(err) === "denied" ? "denied" : "failed");
      });
  }, [mounted]);

  useEffect(() => {
    load();
  }, [load]);

  const upload = (kind: Kind, file: File) => {
    setUploading(kind);
    setUploadFailed(null);
    onboardingApi
      .stageImport(kind, file)
      .then((s) => {
        setState(s);
        refreshGate();
        /*
         * THE FILE LINE (L23): "{file} · N rows · Replace" confirms the right
         * file went in. Lydia's 25 Nov ruling has the server store it (S19,
         * `imports`), which the panel reads first, so it survives a reload;
         * the browser's own name and count are the fallback for a server that
         * doesn't send it.
         */
        file
          .text()
          .then((text) => countCsvRows(text))
          .catch(() => null)
          .then((rows) =>
            setAttached((a) => ({ ...a, [kind]: { name: file.name, rows } })),
          );
      })
      /*
       * A FAILED UPLOAD LEAVES THE PREVIOUS STATE ALONE. Backend replaces a
       * file of the same kind on success; a failure replaced nothing, so the
       * screen must not clear what a school already staged.
       */
      .catch((err) =>
        setUploadFailed({
          kind,
          reason: err instanceof ApiError ? apiErrorMessage(err.detail) : null,
        }),
      )
      .finally(() => setUploading(null));
  };

  const decide = (proposal: ClassMergeProposal, merge: boolean) => {
    setDeciding(proposal.key);
    setDecideFailed(null);
    onboardingApi
      .decideMerges([
        { key: proposal.key, merge, keepName: merge ? proposal.proposedName : null },
      ])
      .then((s) => {
        setState(s);
        setAnswered((a) => [...a, { proposal, merge }]);
        refreshGate();
      })
      .catch((err) =>
        setDecideFailed({
          key: proposal.key,
          reason: err instanceof ApiError ? apiErrorMessage(err.detail) : null,
        }),
      )
      .finally(() => setDeciding(null));
  };

  /*
   * RENAME OR DROP A DERIVED CLASS (Lydia, 11 Nov: allowed before anything in
   * that import is activated). `PATCH /onboarding/classes`, keyed on
   * `normalisedName`, answers with the state as it now stands - a dropped
   * class leaves the list, and its students leave the counts. Since S34 (live
   * b9142de) the server takes it until activation, and after Confirm the edit
   * reaches the class Confirm made, so the confirmed screen offers Rename too.
   */
  const correct = (c: DerivedClass, change: { renameTo: string } | { drop: true }) => {
    setCorrecting(c.normalisedName);
    setCorrectFailed(null);
    onboardingApi
      .correctClasses([{ normalisedName: c.normalisedName, ...change }])
      .then((s) => {
        setState(s);
        refreshGate();
      })
      .catch((err: unknown) => {
        /*
         * Confirmed meanwhile - another admin, or another tab. The page reads
         * again and moves on to the confirmed step. The server's sentence
         * ("The roster is confirmed. Change classes in the admin console.")
         * is not shown: until the school is active the console pauses class
         * changes, so it would send an admin where they can't act (raised).
         */
        // Since S34 the refusal is activation's (`onboarding_already_activated`);
        // the older code is kept for a server before it.
        const code = err instanceof ApiError ? apiErrorCode(err.detail) : null;
        if (code === "onboarding_already_confirmed" || code === "onboarding_already_activated") {
          load();
          return;
        }
        setCorrectFailed({
          key: c.normalisedName,
          reason: err instanceof ApiError ? apiErrorMessage(err.detail) : null,
        });
      })
      .finally(() => setCorrecting(null));
  };

  const confirm = () => {
    setConfirming(true);
    setConfirmFailed(false);
    onboardingApi
      .confirm()
      .then((s) => {
        setState(s);
        refreshGate();
      })
      .catch(() => setConfirmFailed(true))
      .finally(() => setConfirming(false));
  };

  if (phase === "loading") {
    return <div className={cn(CARD, "mt-5 h-[380px] animate-pulse")} />;
  }
  if (phase === "denied") {
    return <NoAccess className="mt-5" what="the roster upload" />;
  }
  if (phase === "failed" || !state) {
    return (
      <ReadFailed
        what="your roster upload"
        onRetry={() => {
          setPhase("loading");
          load();
        }}
      />
    );
  }

  /*
   * AN ACTIVE SCHOOL DOES NOT UPLOAD A ROSTER. Backend, 25 Sep: the import
   * refuses a school past confirm, and must - confirm prices the whole file as
   * a fresh roster, so a running school would be invoiced a second time for
   * children it already pays for. Adding people mid-term is Students and
   * Teachers. The empty-state links still lead here, so the page says where
   * to go rather than offering two upload panels that can only fail.
   */
  if (state.stage === "activated") {
    return <AlreadyActive />;
  }

  /*
   * A CONFIRMED ROSTER IS DONE HERE, AND THE NEXT STEP IS PAYING. This used to
   * leave the school on What Nevo found with Confirm greyed out, and nothing
   * anywhere linked to the pay-and-activate screen - a school that did
   * everything right was stranded one step from the end. The upload panels do
   * not come back either: the server refuses imports past confirm.
   */
  if (state.stage === "confirmed" || state.stage === "awaiting_payment") {
    return (
      <RosterConfirmed
        state={state}
        correcting={correcting}
        correctFailed={correctFailed}
        onCorrect={correct}
      />
    );
  }

  const staged = hasStaged(state);
  const counts = foundCounts(state);

  return (
    <div className="mx-auto w-full max-w-[1040px] px-[38px] py-[34px] xl:px-[52px] xl:py-11">
      <div className="mx-auto max-w-[860px]">
        <p className="m-0 text-[13px] text-nevo-near-black/68">
          {showFound ? "Getting to active · Add your roster" : "Getting to active"}
        </p>

        {showFound && staged ? (
          <WhatNevoFound
            state={state}
            counts={counts}
            confirming={confirming}
            confirmFailed={confirmFailed}
            onBack={() => setShowFound(false)}
            onConfirm={confirm}
            answered={answered}
            deciding={deciding}
            decideFailed={decideFailed}
            onDecide={decide}
            correcting={correcting}
            correctFailed={correctFailed}
            onCorrect={correct}
          />
        ) : (
          <>
            <h2 className="mt-1.5 text-[23px] font-semibold tracking-[-0.018em] text-nevo-near-black xl:text-[28px]">
              Add your roster
            </h2>
            <p className="mt-2 max-w-[62ch] text-[15px] leading-[1.55] text-nevo-near-black/68">
              Nevo reads your class names out of these files and builds your
              classes for you. Upload either file first &ndash; whichever
              arrives first sets the class list.
            </p>

            {/* Side by side from 1280 (D24 desktop); one column below, as
                its tablet frame draws it (SCRUM-347: desktop starts at 1280). */}
            <div className="mt-6 grid gap-4 xl:grid-cols-2">
              {KINDS.map((k) => (
                <DropPanel
                  key={k.kind}
                  title={k.title}
                  sub={k.sub}
                  busy={uploading === k.kind}
                  failed={uploadFailed?.kind === k.kind}
                  reason={uploadFailed?.kind === k.kind ? uploadFailed.reason : null}
                  onFile={(f) => upload(k.kind, f)}
                  attached={storedImport(state, k.kind) ?? attached[k.kind] ?? null}
                  columns={templates[k.kind]?.columns ?? null}
                  tmpl={k.tmpl}
                  fetchTemplate={() => {
                    const held = templates[k.kind];
                    return held ? Promise.resolve(held.blob) : onboardingApi.template(k.template);
                  }}
                  file={k.file}
                />
              ))}
            </div>

            <p className="mt-5 max-w-[62ch] text-[13px] leading-[1.55] text-nevo-near-black/68">
              {/* Only true while a list is on screen to point at. */}
              {KINDS.some((k) => templates[k.kind]?.columns)
                ? "The format is strict, which is why the columns are shown here. "
                : null}
              You&rsquo;ll see and confirm everything Nevo derives on the next
              screen before anything is created.
            </p>

            {/*
              * The way forward exists only once something is staged. Before
              * that there is genuinely nothing to look at, and a button that
              * leads to an empty screen is worse than one that is not there.
              */}
            {staged ? (
              <button
                type="button"
                onClick={() => setShowFound(true)}
                className="mt-5 h-[48px] cursor-pointer rounded-[10px] bg-nevo-navy px-6 text-[15px] font-semibold text-nevo-cream transition-[filter] hover:brightness-110"
              >
                See what Nevo found
              </button>
            ) : null}
          </>
        )}
      </div>
    </div>
  );
}

function RosterConfirmed({
  state,
  correcting,
  correctFailed,
  onCorrect,
}: {
  state: OnboardingState;
  correcting: string | null;
  correctFailed: { key: string; reason: string | null } | null;
  onCorrect: (c: DerivedClass, change: { renameTo: string } | { drop: true }) => void;
}) {
  const students = `${state.studentCount} ${state.studentCount === 1 ? "student" : "students"}`;
  const classes = `${state.classes.length} ${state.classes.length === 1 ? "class" : "classes"}`;
  return (
    <div className="mx-auto w-full max-w-[1040px] px-[38px] py-[34px] xl:px-[52px] xl:py-11">
      <div className="mx-auto max-w-[860px]">
        <p className="m-0 text-[13px] text-nevo-near-black/68">Getting to active</p>
        <h2 className="mt-1.5 text-[23px] font-semibold tracking-[-0.018em] text-nevo-near-black xl:text-[28px]">
          Your roster is confirmed
        </h2>
        <p className="mt-2 max-w-[62ch] text-[15px] leading-[1.55] text-nevo-near-black/68">
          {students} across {classes}. One step is left: pay for the year, and
          your school switches on for everyone.
        </p>
        <Link
          href="/admin/activate"
          className="mt-6 inline-flex h-[48px] cursor-pointer items-center rounded-[10px] bg-nevo-navy px-6 text-[15px] font-semibold text-nevo-cream transition-[filter] hover:brightness-110"
        >
          Pay for the year
        </Link>

        {/*
          * S34 (live b9142de): a rename after Confirm reaches the class
          * Confirm made, until the school is active - so the classes are here
          * with Rename. NOT Drop: its words (Lydia, 16 Nov) say the class "has
          * not been created yet, so nothing is deleted", which stops being
          * true at Confirm (raised for her words).
          */}
        {state.classes.length > 0 ? (
          <>
            <h3 className="mt-9 text-[13px] font-semibold tracking-[0.05em] text-nevo-near-black/68 uppercase">
              Classes Nevo derived
            </h3>
            <div className={cn(CARD, "mt-3 divide-y divide-nevo-near-black/7")}>
              {state.classes.map((c) => (
                <DerivedClassRow
                  key={c.normalisedName}
                  c={c}
                  busy={correcting !== null}
                  saving={correcting === c.normalisedName}
                  failed={correctFailed?.key === c.normalisedName ? correctFailed : null}
                  onCorrect={onCorrect}
                  canDrop={false}
                />
              ))}
            </div>
          </>
        ) : null}
      </div>
    </div>
  );
}

function AlreadyActive() {
  return (
    <div className="mx-auto w-full max-w-[1040px] px-[38px] py-[34px] xl:px-[52px] xl:py-11">
      <div className="mx-auto max-w-[860px]">
        <h2 className="m-0 text-[23px] font-semibold tracking-[-0.018em] text-nevo-near-black xl:text-[28px]">
          Your school is already set up
        </h2>
        <p className="mt-2 max-w-[62ch] text-[15px] leading-[1.55] text-nevo-near-black/68">
          The roster upload is for getting a school started. To add someone
          now, add a student from Students or invite a teacher from Teachers.
        </p>
        <div className="mt-5 flex flex-wrap gap-3">
          <Link
            href="/admin/students"
            className="inline-flex h-[44px] cursor-pointer items-center rounded-[10px] bg-nevo-navy px-5 text-[14.5px] font-semibold text-nevo-cream transition-[filter] hover:brightness-110"
          >
            Go to Students
          </Link>
          <Link
            href="/admin/teachers"
            className="inline-flex h-[44px] cursor-pointer items-center rounded-[10px] border border-nevo-near-black/15 px-5 text-[14.5px] font-semibold text-nevo-near-black transition-colors hover:bg-nevo-near-black/[0.03]"
          >
            Go to Teachers
          </Link>
        </div>
      </div>
    </div>
  );
}

function DropPanel({
  title,
  sub,
  busy,
  failed,
  reason,
  onFile,
  columns,
  tmpl,
  fetchTemplate,
  file,
  attached,
}: {
  title: string;
  sub: string;
  busy: boolean;
  failed: boolean;
  /** The server's sentence, when it gave one. See `uploadFailed`. */
  reason: string | null;
  onFile: (f: File) => void;
  /** The file this panel took this visit, from the browser (L23). */
  attached: { name: string; rows: number | null } | null;
  /** The template's own header row; null draws no list. */
  columns: string[] | null;
  tmpl: string;
  fetchTemplate: () => Promise<Blob>;
  file: string;
}) {
  const input = useRef<HTMLInputElement>(null);
  const [over, setOver] = useState(false);
  const [download, setDownload] = useState<"" | "loading" | "failed">("");

  const downloadIt = () => {
    if (download === "loading") return;
    setDownload("loading");
    fetchTemplate()
      .then((blob) => {
        saveFile(blob, file);
        setDownload("");
      })
      // No red, and no dead end: it says what happened and stays pressable.
      .catch(() => setDownload("failed"));
  };

  return (
    <div className={cn(CARD, "px-[22px] py-[20px]")}>
      <h3 className="m-0 text-[16px] font-semibold text-nevo-near-black">
        {title}
      </h3>
      <p className="mt-1 text-[13px] leading-[1.5] text-nevo-near-black/68">
        {sub}
      </p>

      {columns ? (
        <div className="mt-4 rounded-[10px] border border-nevo-near-black/10 bg-nevo-cream px-3.5 py-3">
          <p className="m-0 text-[11px] font-semibold uppercase tracking-[0.06em] text-nevo-near-black/68">
            Expected columns
          </p>
          <ul
            aria-label={`Expected columns for ${title.toLowerCase()}`}
            className="m-0 mt-2 flex list-none flex-wrap gap-1.5 p-0"
          >
            {columns.map((c) => (
              <li
                key={c}
                className="rounded-[6px] bg-nevo-navy/[0.09] px-[9px] py-1 font-mono text-[12px] text-nevo-navy"
              >
                {c}
              </li>
            ))}
          </ul>
        </div>
      ) : null}

      <div
        onDragOver={(e) => {
          e.preventDefault();
          setOver(true);
        }}
        onDragLeave={() => setOver(false)}
        onDrop={(e) => {
          e.preventDefault();
          setOver(false);
          const f = e.dataTransfer.files?.[0];
          if (f) onFile(f);
        }}
        className={cn(
          "mt-4 flex h-[120px] flex-col items-center justify-center rounded-[10px] border border-dashed px-4 text-center transition-colors",
          over ? "border-nevo-navy bg-nevo-navy/[0.04]" : "border-nevo-near-black/20",
        )}
      >
        {busy ? (
          <span className="text-[13.5px] text-nevo-near-black/68">
            Reading your file&hellip;
          </span>
        ) : attached ? (
          /* D24 OB-01's attached row: the file, its rows, and Replace. */
          <span data-attached className="flex w-full items-center gap-3 text-left">
            <span className="min-w-0 flex-1 truncate text-[13.5px] font-medium text-nevo-near-black">
              {attached.rows === null
                ? attached.name
                : `${attached.name} · ${attached.rows} ${attached.rows === 1 ? "row" : "rows"}`}
            </span>
            <button
              type="button"
              onClick={() => input.current?.click()}
              className="flex-none cursor-pointer text-[12px] font-semibold text-nevo-navy hover:opacity-75"
            >
              Replace
            </button>
          </span>
        ) : (
          <>
            <span className="text-[13.5px] text-nevo-near-black/68">
              Drop a file here or
            </span>
            <button
              type="button"
              onClick={() => input.current?.click()}
              className="mt-1 cursor-pointer text-[13.5px] font-semibold text-nevo-navy hover:opacity-75"
            >
              browse
            </button>
          </>
        )}
        <input
          ref={input}
          type="file"
          accept=".csv,text/csv"
          aria-label={`Upload ${title.toLowerCase()}`}
          className="hidden"
          onChange={(e) => {
            const f = e.target.files?.[0];
            if (f) onFile(f);
            // So the same file can be chosen twice after a correction.
            e.target.value = "";
          }}
        />
      </div>

      {failed ? (
        <p className="m-0 mt-3 text-[13px] leading-[1.5] text-nevo-navy">
          {reason ? (
            <>
              {reason} Nothing has changed.
            </>
          ) : (
            <>
              We couldn&rsquo;t read that just now. Nothing has changed &ndash;
              try again in a moment.
            </>
          )}
        </p>
      ) : null}

      <button
        type="button"
        onClick={downloadIt}
        className="mt-3.5 inline-flex cursor-pointer items-center gap-[7px] text-[13px] font-semibold text-nevo-navy hover:underline"
      >
        {download === "loading" ? "Fetching…" : `Download the ${tmpl} template`}
      </button>
      {download === "failed" ? (
        <p className="m-0 mt-1 text-[12.5px] text-nevo-near-black/68">
          That didn&rsquo;t download. Try again in a moment.
        </p>
      ) : null}
    </div>
  );
}

function WhatNevoFound({
  state,
  counts,
  confirming,
  confirmFailed,
  onBack,
  onConfirm,
  answered,
  deciding,
  decideFailed,
  onDecide,
  correcting,
  correctFailed,
  onCorrect,
}: {
  state: OnboardingState;
  counts: ReturnType<typeof foundCounts>;
  confirming: boolean;
  confirmFailed: boolean;
  onBack: () => void;
  onConfirm: () => void;
  answered: { proposal: ClassMergeProposal; merge: boolean }[];
  deciding: string | null;
  decideFailed: { key: string; reason: string | null } | null;
  onDecide: (proposal: ClassMergeProposal, merge: boolean) => void;
  correcting: string | null;
  correctFailed: { key: string; reason: string | null } | null;
  onCorrect: (c: DerivedClass, change: { renameTo: string } | { drop: true }) => void;
}) {
  const toFix = toFixLabel(counts.toFix);
  const merges = openMerges(state);
  const mergesLeft = mergesLeftLine(merges.length);
  /** The details when the server sends them, else the names alone. */
  const found =
    state.teacherDetailsFound ??
    (state.teachersFound ?? []).map((name) => ({ name, email: null, classes: [] as string[] }));

  return (
    <>
      <h2 className="mt-1.5 text-[23px] font-semibold tracking-[-0.018em] text-nevo-near-black xl:text-[28px]">
        What Nevo found
      </h2>
      <p className="mt-2 max-w-[64ch] text-[15px] leading-[1.55] text-nevo-near-black/68">
        Nevo read your files and derived these classes, teachers and students.
        Nothing is created until you confirm.
      </p>

      <div className="mt-6 flex flex-wrap gap-3.5">
        <Tile n={counts.classes} label="classes" />
        <Tile n={counts.teachers} label="teachers" />
        <Tile n={counts.students} label="students read cleanly" />
        {/* Absent at zero: a clean file has no position to state. */}
        {toFix ? <Tile n={counts.toFix} label="rows to fix" /> : null}
      </div>

      {merges.length > 0 || answered.length > 0 ? (
        <section aria-label="Classes that may be one class">
          <h3 className="mt-9 text-[13px] font-semibold tracking-[0.05em] text-nevo-near-black/68 uppercase">
            Classes that may be one class
          </h3>
          <p className="mt-2 max-w-[64ch] text-[14px] leading-[1.55] text-nevo-near-black/68">
            Nevo found these names close enough to be the same class written
            two ways. Answer each once; your headcount, and so your invoice,
            depends on it.
          </p>
          <div className={cn(CARD, "mt-3 divide-y divide-nevo-near-black/7")}>
            {answered.map(({ proposal: p, merge }) => (
              <div key={p.key} className="px-[22px] py-3.5 text-[14.5px] text-nevo-near-black">
                {/*
                  * No "Change", which the frame draws: a yes has folded the
                  * students together and a no is remembered, and the contract
                  * undoes neither. Offering it would promise a reversal.
                  */}
                {merge ? (
                  <>
                    One class: <strong className="font-semibold">{p.proposedName}</strong> &middot;{" "}
                    {p.studentCount}
                  </>
                ) : (
                  <>
                    {p.candidates.length} classes, kept exactly as your school wrote them:{" "}
                    {p.candidates.map((c) => c.name).join(", ")}.
                  </>
                )}
              </div>
            ))}
            {merges.map((p) => {
              const busy = deciding === p.key;
              const failed = decideFailed?.key === p.key ? decideFailed : null;
              return (
                <div key={p.key} className="px-[22px] py-4">
                  <p className="m-0 text-[14.5px] leading-[1.5] text-nevo-near-black">
                    {mergeSpellings(p)}: same class?
                  </p>
                  <div className="mt-3 flex flex-wrap gap-2.5">
                    <button
                      type="button"
                      onClick={() => onDecide(p, true)}
                      disabled={deciding !== null}
                      className="h-[42px] cursor-pointer rounded-[10px] bg-nevo-navy px-4 text-[14px] font-semibold text-nevo-cream transition-[filter] hover:brightness-110 disabled:cursor-default disabled:opacity-55"
                    >
                      {busy ? "Saving…" : "Same class"}
                    </button>
                    <button
                      type="button"
                      onClick={() => onDecide(p, false)}
                      disabled={deciding !== null}
                      className="h-[42px] cursor-pointer rounded-[10px] border-[1.5px] border-nevo-near-black/16 px-4 text-[14px] font-semibold text-nevo-near-black/75 transition-colors hover:bg-nevo-near-black/[0.04] disabled:cursor-default disabled:opacity-55"
                    >
                      Keep separate
                    </button>
                  </div>
                  {failed ? (
                    <p className="m-0 mt-2 text-[13px] leading-[1.5] text-nevo-navy">
                      {failed.reason ?? "That answer didn’t save. Nothing has changed – try again."}
                    </p>
                  ) : null}
                </div>
              );
            })}
          </div>
        </section>
      ) : null}

      {state.rejected.length > 0 ? (
        <RejectedList rows={state.rejected} />
      ) : null}

      {state.classes.length > 0 ? (
        <>
          <h3 className="mt-9 text-[13px] font-semibold tracking-[0.05em] text-nevo-near-black/68 uppercase">
            Classes Nevo derived
          </h3>
          <div className={cn(CARD, "mt-3 divide-y divide-nevo-near-black/7")}>
            {state.classes.map((c) => (
              <DerivedClassRow
                key={c.normalisedName}
                c={c}
                busy={correcting !== null}
                saving={correcting === c.normalisedName}
                failed={correctFailed?.key === c.normalisedName ? correctFailed : null}
                onCorrect={onCorrect}
              />
            ))}
          </div>
        </>
      ) : null}

      {/* D24's "Teachers found": see the header. Absent when the server sent
          none, never an empty panel. */}
      {found.length > 0 ? (
        <>
          <h3 className="mt-9 text-[13px] font-semibold tracking-[0.05em] text-nevo-near-black/68 uppercase">
            Teachers found
          </h3>
          <ul className={cn(CARD, "m-0 mt-3 list-none divide-y divide-nevo-near-black/7 p-0")}>
            {found.map((t, i) => (
              <li key={`${t.name}-${i}`} className="flex items-center gap-3 px-[22px] py-3">
                <Avatar name={t.name} email={t.email} size={34} />
                <span className="flex min-w-0 flex-col">
                  <span className="truncate text-[14.5px] font-semibold text-nevo-near-black">
                    {t.name}
                  </span>
                </span>
              </li>
            ))}
          </ul>
        </>
      ) : null}

      {mergesLeft ? (
        /* Why Confirm is closed, said where the button is. */
        <p className="mt-6 max-w-[56ch] text-[13.5px] leading-[1.5] text-nevo-near-black/68">
          {mergesLeft}
        </p>
      ) : null}

      {confirmFailed ? (
        <p className="mt-6 max-w-[56ch] text-[13.5px] leading-[1.5] text-nevo-navy">
          We couldn&rsquo;t confirm that just now. Nothing has been created
          &ndash; your files are still here, so try again in a moment.
        </p>
      ) : null}

      <div className="mt-7 flex flex-wrap items-center gap-3">
        <button
          type="button"
          onClick={onConfirm}
          disabled={confirming || !mayConfirm(state)}
          className="h-[48px] cursor-pointer rounded-[10px] bg-nevo-navy px-6 text-[15px] font-semibold text-nevo-cream transition-[filter] hover:brightness-110 disabled:cursor-default disabled:opacity-55 disabled:hover:brightness-100"
        >
          {confirming
            ? "Confirming…"
            : `Confirm ${counts.students} ${counts.students === 1 ? "student" : "students"}`}
        </button>
        <button
          type="button"
          onClick={onBack}
          className="h-[48px] cursor-pointer rounded-[10px] px-4 text-[15px] font-semibold text-nevo-near-black/70 transition-colors hover:bg-nevo-near-black/[0.05]"
        >
          Back to upload
        </button>
      </div>
    </>
  );
}

/**
 * One class Nevo derived, with Rename and Drop (Lydia, 11 Nov). D24 draws the
 * row as a name and a count only. The drop line is Lydia's (16 Nov); Save and
 * Cancel are the controls' plain names. Confirm is the line (Lydia, 12 Nov):
 * a class already created (`committed`) is past correcting, so it offers
 * neither.
 */
function DerivedClassRow({
  c,
  busy,
  saving,
  failed,
  onCorrect,
  canDrop = true,
}: {
  c: DerivedClass;
  busy: boolean;
  saving: boolean;
  failed: { reason: string | null } | null;
  onCorrect: (c: DerivedClass, change: { renameTo: string } | { drop: true }) => void;
  /** Before Confirm only: Drop's words are true only while nothing is created. */
  canDrop?: boolean;
}) {
  const [mode, setMode] = useState<"idle" | "renaming" | "dropping">("idle");
  const [name, setName] = useState(c.name);
  const students = `${c.studentCount} ${c.studentCount === 1 ? "student" : "students"}`;
  const next = name.trim();
  const TEXT_BTN =
    "cursor-pointer text-[13.5px] font-semibold text-nevo-navy hover:underline disabled:cursor-default disabled:opacity-55 disabled:hover:no-underline";

  return (
    <div className="px-[22px] py-3.5">
      {mode === "renaming" ? (
        <form
          className="flex flex-wrap items-center gap-3"
          onSubmit={(e) => {
            e.preventDefault();
            if (!next || next === c.name) return;
            onCorrect(c, { renameTo: next });
            setMode("idle");
          }}
        >
          <label className="sr-only" htmlFor={`rename-${c.normalisedName}`}>
            New name for {c.name}
          </label>
          <input
            id={`rename-${c.normalisedName}`}
            value={name}
            maxLength={255}
            onChange={(e) => setName(e.target.value)}
            className="h-10 min-w-0 flex-1 rounded-[9px] border-[1.5px] border-nevo-near-black/16 bg-nevo-cream-elevated px-3 text-[15px] text-nevo-near-black outline-none focus:border-nevo-navy"
          />
          <button type="submit" disabled={!next || next === c.name} className={TEXT_BTN}>
            Save
          </button>
          <button
            type="button"
            onClick={() => {
              setName(c.name);
              setMode("idle");
            }}
            className={TEXT_BTN}
          >
            Cancel
          </button>
        </form>
      ) : (
        <div className="flex items-center justify-between gap-4">
          <span className="min-w-0 truncate text-[15px] font-semibold text-nevo-near-black">
            {c.name}
          </span>
          <span className="flex shrink-0 items-center gap-4">
            <span className="text-[13.5px] text-nevo-near-black/68">{students}</span>
            {c.committed ? null : saving ? (
              <span className="text-[13.5px] text-nevo-near-black/68">Saving&hellip;</span>
            ) : mode === "idle" ? (
              <>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => setMode("renaming")}
                  className={TEXT_BTN}
                >
                  Rename
                </button>
                {canDrop ? (
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => setMode("dropping")}
                    className={TEXT_BTN}
                  >
                    Drop
                  </button>
                ) : null}
              </>
            ) : null}
          </span>
        </div>
      )}
      {mode === "dropping" ? (
        <div className="mt-2.5 flex flex-wrap items-center gap-x-4 gap-y-2">
          {/* Lydia's words, 16 Nov. True only before Confirm - which is the
              only time this row offers Drop - since nothing is created yet. */}
          <p className="m-0 text-[13.5px] leading-[1.5] text-nevo-near-black/70">
            Remove this class from the import. It has not been created yet, so nothing is deleted.
          </p>
          <button
            type="button"
            disabled={busy}
            onClick={() => {
              onCorrect(c, { drop: true });
              setMode("idle");
            }}
            className={TEXT_BTN}
          >
            Drop {c.name}
          </button>
          {/* Lydia 19 Nov (L29), approved by Olayinka: the positive action.
              "Cancel" could mean the import or the classes; this keeps them. */}
          <button type="button" onClick={() => setMode("idle")} className={TEXT_BTN}>
            Keep these classes
          </button>
        </div>
      ) : null}
      {failed ? (
        <p role="alert" className="m-0 mt-2 text-[13px] leading-[1.5] text-nevo-navy">
          {failed.reason ?? "That didn’t save, and nothing has changed. Try again in a moment."}
        </p>
      ) : null}
    </div>
  );
}

function Tile({ n, label }: { n: number; label: string }) {
  return (
    <div className={cn(CARD, "min-w-[140px] px-[20px] py-[16px]")}>
      <p className="m-0 text-[26px] font-semibold tracking-[-0.02em] text-nevo-near-black">
        {n}
      </p>
      <p className="m-0 mt-0.5 text-[13px] text-nevo-near-black/68">{label}</p>
    </div>
  );
}

/**
 * Every rejection, individually.
 *
 * *"No error is only a count."* The frame's own reasoning, and the same ruling
 * the invitation import already carries: a school creating thirty classes will
 * not notice a count of failures, and did not, when an import of four hundred
 * children reported only that some rows failed.
 *
 * The download is a client-side CSV because the fix happens in the spreadsheet
 * the file came from - OB-01's whole argument is that the format is strict, so
 * there is no inline editor here and the frame does not draw one.
 */
function RejectedList({ rows }: { rows: RejectedRow[] }) {
  const download = () => {
    const blob = new Blob([rejectedCsv(rows)], { type: "text/csv" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "rows-to-fix.csv";
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <>
      <div className="mt-9 flex flex-wrap items-center justify-between gap-3">
        <h3 className="m-0 text-[13px] font-semibold tracking-[0.05em] text-nevo-near-black/68 uppercase">
          Rows to fix before these students can join
        </h3>
        <button
          type="button"
          onClick={download}
          className="cursor-pointer text-[13.5px] font-semibold text-nevo-navy hover:opacity-75"
        >
          Download the {rows.length} {rows.length === 1 ? "row" : "rows"}
        </button>
      </div>

      <div className={cn(CARD, "mt-3 divide-y divide-nevo-near-black/7")}>
        {rows.map((r) => (
          <div
            key={`${r.rowNumber}-${r.field}`}
            className="flex flex-wrap items-baseline gap-x-3 gap-y-1 px-[22px] py-3.5"
          >
            <span className="text-[13px] font-semibold text-nevo-near-black/68">
              Row {r.rowNumber}
            </span>
            <span className="text-[15px] font-semibold break-all text-nevo-near-black">
              {r.value}
            </span>
            <span className="w-full text-[13.5px] leading-[1.5] text-nevo-near-black/68">
              {r.reason}
            </span>
          </div>
        ))}
      </div>

      <p className="mt-3 max-w-[62ch] text-[13px] leading-[1.55] text-nevo-near-black/68">
        These can be fixed now or left for later &ndash; they simply won&rsquo;t
        join until they&rsquo;re sorted.
      </p>
    </>
  );
}

/**
 * L23: the file this panel last took, as the server stored it (S19) - the
 * latest of its kind - or null when it sent none.
 */
function storedImport(
  state: OnboardingState,
  kind: Kind,
): { name: string; rows: number | null } | null {
  const latest = (state.imports ?? [])
    .filter((i) => i.kind === kind && i.fileName.trim())
    .sort((a, b) => b.uploadedAt.localeCompare(a.uploadedAt))[0];
  return latest
    ? { name: latest.fileName, rows: Number.isFinite(latest.rowCount) ? latest.rowCount : null }
    : null;
}
