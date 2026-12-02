"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { useAuth, useSignals, type TrackEvent } from "@/hooks";
import {
  arriveAtSequence,
  CONTINUE_ROUTE,
  claimOnboardingDraft,
  clearOnboardingDraft,
  entryIdentityFromDraft,
  markRunFinished,
  mergeOnboardingDraft,
  rememberOnboardedStudent,
} from "@/lib/auth/onboarding";
import { useHydrated } from "@/hooks/useHydrated";
import { useDoor } from "@/hooks/useDoor";
import { getSession } from "@/lib/auth/session";
import {
  bindFirstPin,
  startEntrySession,
  type EntryPinElsewhere,
} from "@/lib/auth/firstPin";
import { handEntryBack } from "@/lib/auth/entryHandBack";
import { handSignInOver } from "@/lib/auth/signInHandoff";
import { enterFirstLesson } from "@/lib/auth/entryGate";
import { useNextLessonHref } from "@/hooks/useNextLessonHref";
import {
  flushPendingBaseline,
  readPendingBaseline,
} from "@/lib/profiling/pendingBaseline";
import { ONBOARDING_SIGNAL_TYPES } from "@/lib/constants";
import { randomId } from "@/lib/utils";
import { ONBOARDING_MODULES } from "@/lib/api/probe";
import { ProfilingFlow } from "@/components/student/Profiling/ProfilingFlow";
import { DomainProbeStep } from "@/components/student/Profiling/DomainProbeModule";
import { ProfilingIntro } from "@/components/student/Profiling/ProfilingIntro";
import { QuestSegments } from "@/components/student/Profiling/QuestMap";
import { Letterbox } from "@/components/student/Shell/Letterbox";
import { ErrorScreen } from "@/components/shared/SystemScreens";
import {
  WaitingOnConsent,
  type WaitingHold,
} from "@/components/student/Entry/WaitingOnConsent";
import { TransitionScreen } from "./TransitionScreen";
import { LearningNotice } from "./LearningNotice";
import { AgeCheckHold } from "./AgeCheckHold";
import { PinCreationScreen } from "./PinCreationScreen";
import { YoureInScreen } from "./YoureInScreen";

/** 00c, for a child the PIN route says already has a PIN. */
const SIGN_BACK_IN = "/auth/sign-in";
/** 05 Entry, for a pair the PIN route no longer finds. */
const ENTRY = "/student/onboarding/school";

/**
 * Onboarding Phase C — one continuous experience: a calm transition, the
 * Baseline Cognitive Profiling flow's first three modules (SCRUM-104 — design
 * retired the Observed Interaction Sequence's four activities and this flow
 * took their slot), the learning notice, PIN Creation, Module 4 (the domain
 * probe), Profiling Complete, and the "You're In" hand-off into the app.
 *
 * FOUR MODULES BEFORE ANY LESSON, as Lydia ruled 17 Oct (SCRUM-244): "Module
 * 4 IS the domain probe ... All four run before any lesson." The server
 * refuses a lesson until all four are in. Module 4 is asked by the server and
 * needs the child's account, which the PIN step creates, so it runs after the
 * PIN rather than straight after Module 3 where design draws it (31 IA, 32
 * Prototype). Raised with design and backend; Lydia's own order reads "choose
 * a PIN, four onboarding modules, then Home".
 *
 * THE NOTICE COMES AFTER THE BASELINE, and design settled that on 1 Oct (D10).
 * The parent consents and the child is informed - two mechanisms, and the
 * notice is not a consent step. Before the activities, "Nevo will get to know
 * how you learn" is an abstraction a child has nothing to attach to; after,
 * it says what they just did was for. It was named a Consent Gate here, and
 * that framing is what once pulled it in front of the baseline.
 * Manual students arrive from 05 Entry, which matched them on the roster and
 * checked their consent first; SSO students from the callback. Only the
 * transition copy and the PIN step differ, driven by the session
 * (`user.method`), never a URL param.
 */
/** Where Go back goes from a Module 4 that failed: the gate is there. */
const LESSONS = "/student/lessons";

export function ObservedInteractionSequence() {
  /*
   * A SESSION THAT IS NOT THIS RUN'S ENDS BEFORE THE RUN READS IT (19 Oct
   * browser-storage audit; `arriveAtSequence`): otherwise this child's
   * onboarding and profiling streams, and the consent read their capture
   * waits on, go up as the last child. Only a DIFFERENT child's session is
   * ended - the run in progress is the one the draft names. An SSO child's
   * own session is kept, and a signed-in child with no run here (back from
   * their first lesson after You're In) is routed on, signed in. During the
   * first render, ahead of every hook below.
   */
  /*
   * AND A RUN ALREADY PAST ITS PIN RESUMES (19 Oct). The PIN made the
   * child's account and signed them in; a reload during Module 4, Complete
   * or You're In started the sequence again from its transition - or, since
   * aa7b2db, ended their own new session. The draft keeps the account the
   * PIN made until You're In, so a reload finds it, keeps the session, and
   * hands the child to the resume for a signed-in child, which asks the
   * server what is left.
   */
  const [arrival] = useState(arriveAtSequence);
  /*
   * DECIDED AFTER HYDRATION (19 Oct). The server knows no session, so it
   * draws the transition; deciding to draw nothing on the first client
   * render tore hydration on every resume. The frame matches until the
   * client is running, and the route on happens then.
   */
  const hydrated = useHydrated();
  const resumes = hydrated && arrival === "routeOn";
  /*
   * A SESSION NOBODY HAS SHOWN TO BE THIS CHILD'S GOES TO 05 TO BE ASKED (19
   * Oct): no run is here, and nothing in this tab says the session is the
   * child holding the tablet. Routing it on would put whoever is there into
   * that account.
   */
  const toEntry = hydrated && arrival === "toEntry";
  // On its way elsewhere, the sequence is a door: its transition's events
  // do not go as the session it found (`doorSession`).
  useDoor(arrival !== "stay");
  const router = useRouter();
  useEffect(() => {
    if (resumes) {
      // Handed on as this tab's own child: Back from the resume routes on
      // again rather than asking 05 (`markRunFinished`).
      markRunFinished(getSession()?.userId);
      // Its work is done: the resume needs none of it.
      clearOnboardingDraft();
      router.replace(CONTINUE_ROUTE);
    } else if (toEntry) {
      router.replace(ENTRY);
    }
  }, [resumes, toEntry, router]);
  const { user } = useAuth();
  const isSso = user?.method === "sso";
  /*
   * The identifier storing the first PIN hands back.
   *
   * A ref rather than state: it is written inside the PIN screen's own store
   * step and read in the completion that immediately follows, so it must not
   * wait for a re-render - and nothing renders from it.
   */
  const identifierRef = useRef<string | null>(null);
  /*
   * One profile-seeding session spans the whole sequence.
   *
   * The id used to be `onboarding-${uuid}`, and the prefix was fatal: the
   * ingest contract declares `sessionId` as `format: uuid`, so every
   * onboarding batch failed the client's own UUID guard and was held until
   * the screen unmounted, taking the child's whole profiling stream with it.
   * A bare UUID plus `sessionType: "onboarding"` is what the 3 Sep contract
   * asks for, and it says the same thing honestly.
   *
   * These events are captured BEFORE the account exists. `useSignals` holds
   * them rather than throwing them at a Bearer-only endpoint, and they go out
   * on the first flush after PIN completion creates the session.
   */
  const [sessionId] = useState(() => randomId());
  const { trackEvent, flush } = useSignals(sessionId, undefined, "onboarding");
  /*
   * THE BASELINE HAS A STREAM OF ITS OWN, typed `profiling` (B43, 5 Oct).
   *
   * Its markers - `baseline_module_start`, `baseline_module_complete`,
   * `baseline_submitted` - rode the `onboarding` stream above. Backend's
   * ruling: `profiling` is the assessment itself, `onboarding` is the
   * account coming into existence - entry, the consent check, PIN creation,
   * which stay up there. On `onboarding` a later re-profiling would produce
   * events indistinguishable from a child's first morning.
   *
   * Owned HERE, not by `ProfilingFlow`, for the same reason the onboarding
   * stream is: before the PIN step there is no session, so its events are
   * held, and a stream that unmounted with the run would take them with it.
   * Its id is also the run's, so the trials go up under the session their
   * markers name.
   */
  const [profilingSessionId] = useState(() => randomId());
  const profiling = useSignals(profilingSessionId, undefined, "profiling");
  const [phase, setPhase] = useState<"transition" | "activities">("transition");
  const [index, setIndex] = useState(0);
  /*
   * The quest map's segments: the modules this child will do (design, 9 Oct).
   * Four, until Module 4 ends without being sat - then the run was three,
   * and Complete says so rather than filling a stop nobody reached.
   * Not knowable earlier for a school-code child: there is no account to ask
   * with until the PIN step. From then it is known before Module 4 draws
   * anything, so its fourth stop never shows for a module that does not run.
   */
  const [segments, setSegments] = useState<number>(ONBOARDING_MODULES.length);
  /** Held by the PIN route at the end of the run (B68), in place as 05 holds. */
  const [held, setHeld] = useState<WaitingHold | null>(null);
  /**
   * Module 4 ended `failed` (SE-211): its read failed, it had nothing to ask
   * while still owed, or the subject was refused. The count of tries keys a
   * fresh Module 4 on Try again, which reads it again from the start.
   */
  const [probeFailed, setProbeFailed] = useState(false);
  const [probeTries, setProbeTries] = useState(0);
  /**
   * The capture session the profiling run parked its trials under.
   *
   * Handed to `flushPendingBaseline` so the trials have to be THIS run's every
   * time, not merely whatever is parked. Before the join path stored a
   * session, a mismatched token was doing that job by accident; it is not
   * doing it any more.
   */
  const parkedRunRef = useRef<string | null>(null);
  /** False once this sequence, and the signal stream it owns, has gone. */
  const alive = useRef(true);
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);
  /*
   * THE DRAFT IS THIS RUN'S WHILE IT IS OPEN (19 Oct browser-storage audit).
   * A session ending takes the draft with it, but not from a child still
   * using it: the last child's session lapsing under this run, or this
   * child's own first PIN replacing it, must not take the pair their PIN is
   * stored against, their name, or 05's consent answer. The run clears it
   * itself at its end.
   */
  useEffect(() => claimOnboardingDraft(), []);

  /*
   * Deliver this run's parked baseline, and only THEN say so.
   *
   * `baseline_submitted` reaches the engine since 1 Oct, and `ProfilingFlow`
   * fired it when the run was parked - a claim that was false whenever the
   * submit later failed or never came. It is tracked here instead: only when
   * `POST /api/baseline/trials` succeeded, only for the trials THIS run parked
   * (an older run in the slot is not this baseline), and only while this
   * stream still exists. Trials delivered later by `StudentShell`'s flush,
   * after this sequence has gone, send no event at all rather than one on
   * some other stream.
   *
   * On the `profiling` stream (B43), and with no payload: the catalogue
   * declares none for it. The module list it carried came from the feature
   * vector, which is gone.
   */
  const deliverBaseline = async (owner: string, run: string | null) => {
    // This run's own parked trials, on their own shelf since 19 Oct.
    const ours = run !== null && readPendingBaseline({ run })?.sessionId === run;
    const ok = await flushPendingBaseline(owner, run);
    if (ok && ours && alive.current) {
      profiling.trackEvent(ONBOARDING_SIGNAL_TYPES.BASELINE_SUBMITTED);
    }
  };

  /*
   * The PIN route refused the first PIN with something that is not 15's to
   * show (B68). Nothing is signed in or remembered, and the draft goes: the
   * child is not finishing this run. The baseline stays parked, and only an
   * account it belongs to can deliver it.
   */
  const refused = (refusal: EntryPinElsewhere) => {
    const entry = entryIdentityFromDraft();
    clearOnboardingDraft();
    switch (refusal) {
      case "has-pin":
        // 00c, with what they typed on 05 - as 05 does for `accountReady`.
        if (entry) {
          handSignInOver({
            schoolCode: entry.schoolCode,
            identifier: entry.admissionNumber,
          });
        }
        router.push(SIGN_BACK_IN);
        return;
      case "not-found":
        // 05's miss, with the pair as typed: what they would meet now.
        if (entry) handEntryBack(entry);
        router.push(ENTRY);
        return;
      case "consent":
      case "age-check":
        setHeld(refusal);
    }
  };

  /*
   * THE TABLET FRAME AT DESKTOP WIDTH (D207) goes on the holds, the
   * Transition and the profiling run - Module 4 and Complete included, which
   * are its screens wherever they fall - and not on the notice, PIN creation
   * or You're In, which are drawn on the signed-in canvas with desktop
   * compositions. So it is placed per screen here rather than over the whole
   * route - see `Letterbox`.
   */
  // 05's hold for the age check, with its Back, as 05 would show it.
  // On the way to the resume: nothing of a run that is already past this.
  if (resumes || toEntry) return null;
  if (held === "age-check")
    return (
      <Letterbox>
        <AgeCheckHold />
      </Letterbox>
    );
  if (held)
    return (
      <Letterbox>
        <WaitingOnConsent hold={held} />
      </Letterbox>
    );

  if (phase === "transition") {
    return (
      <Letterbox>
        <TransitionScreen
          path={isSso ? "sso" : "manual"}
          onDone={() => setPhase("activities")}
          track={trackEvent}
        />
      </Letterbox>
    );
  }

  const advance = () => setIndex((i) => i + 1);

  /*
   * An SSO child is signed in for the whole sequence and never reaches the PIN
   * step that delivers everyone else's baseline, so theirs is parked under
   * their own id and sent from here. `method: "sso"` is written only by the
   * SSO callback, and survives a reload for that same account and no other
   * (`setSession` carries it across a refresh only when the user id matches),
   * so the owner is always the account that signed in through SSO.
   */
  const ssoOwner = isSso ? (user?.id ?? null) : null;

  if (index === 0) {
    return (
      <Letterbox>
        <ProfilingFlow
          segments={segments}
          track={profiling.trackEvent}
          runId={profilingSessionId}
          ownerUserId={ssoOwner}
          onDone={(runSessionId) => {
            parkedRunRef.current = runSessionId;
            if (ssoOwner) void deliverBaseline(ssoOwner, runSessionId);
            advance();
          }}
        />
      </Letterbox>
    );
  }

  if (index === 1) {
    return <LearningNotice onContinue={advance} />;
  }

  if (index === 2) {
    return (
      <PinCreationScreen
        sso={isSso}
        /*
         * The child 05 matched has no session yet, so there is nothing to
         * `POST /auth/pin` against. Storing the first PIN IS what gives them
         * one, and it hands back the login identifier the next sign-in will be
         * checked against.
         *
         * `bindFirstPin` sends the pair 05 matched with the PIN (B64). Any
         * refusal rejects out of here before anything below runs, so nothing
         * is signed in, delivered or remembered, and the PIN screen shows its
         * not-saved or throttled state rather than celebrating a PIN nobody
         * stored - or hands the refusal to `refused`, above.
         */
        onRefused={refused}
        storePin={async (pin) => {
          const entry = entryIdentityFromDraft();
          // A run that did not start on 05 has nobody to attach a PIN to.
          if (!entry) throw new Error("no entry identity");
          const res = await bindFirstPin(entry, pin);
          identifierRef.current = res.loginIdentifier;
          startEntrySession(res);
          // This run's own account now: a reload keeps its session (19 Oct).
          mergeOnboardingDraft({ userId: res.userId });
          /*
           * The baseline this child sat in phase 0 can now reach them.
           *
           * READ THE SECOND ARGUMENT BEFORE CHANGING ANY OF THIS. Until the
           * line above there was no session, and that absence was doing the
           * safety work: a parked vector simply could not be sent. With a
           * session, `session.userId === res.userId` is true by construction
           * and would happily send whatever is parked - including a vector the
           * PREVIOUS child on a shared tablet left behind when their warm-up
           * submit failed. So the flush is told which run parked it, and sends
           * only that one.
           */
          await deliverBaseline(res.userId, parkedRunRef.current);
          /*
           * The onboarding stream held since before the account existed can
           * now be addressed. Flushed HERE rather than on unmount: the child
           * is about to be routed into a lesson, and an unmount flush races
           * that navigation.
           */
          flush();
          profiling.flush();
        }}
        onComplete={() => {
          /*
           * The device remembers this student - but only if the server issued
           * an identifier it will recognise AND the draft carries the school
           * code that is the other half of the credential. SSO students
           * re-enter through their provider, not a PIN.
           *
           * WHEN IT CANNOT, "You're In" NO LONGER SAYS SO (D71, 6 Oct): "You're
           * In is a passive moment of success, and a line about asking for
           * help implies something has gone wrong at the exact moment nothing
           * has." It matters at the next sign-in, not this one.
           */
          // The draft stays until You're In: a reload before then resumes.
          if (!isSso) {
            rememberOnboardedStudent(identifierRef.current, { keepDraft: true });
          }
          advance();
        }}
      />
    );
  }

  /*
   * MODULE 4, NOW THAT THE ACCOUNT EXISTS (SCRUM-244). The server serves and
   * marks it; this records nothing of its own.
   *
   * WITH NO BANK IT MOVES THE CHILD ON (Olayinka, 19 Oct; Teslim's 19 Oct
   * no-question-bank exception): whether it will run is read before any of
   * it is drawn, so a child it will not run for goes straight to Complete -
   * no stretch first, no fourth stop on the map while it is read - and
   * Complete maps the three they did. No placement and no completion is
   * written or assumed here; the server's gate says what comes next. A read
   * that fails does the same, as it did: Complete with the three done, and
   * the gate brings the child back to finish (`OnboardingResume`). So does
   * nothing to ask while readiness still holds Module 4 owed (Teslim, 21 Oct:
   * not a no-bank signal; `nothingToAsk` ends `failed`).
   *
   * BUT A MODULE 4 THAT ENDED `failed` NEVER REACHES COMPLETE (SE-211, audit
   * 30 Nov). Complete says "All set. Nevo is ready for you." and You're In
   * follows, while Module 4 is still owed and the first lesson answers 409
   * `onboarding_required` - a screen saying something untrue (Lydia, 4 Nov).
   * So a read that failed, nothing to ask while owed, or a refused subject
   * says what the resume path says for the same ending (`OnboardingResume`):
   * the house error, whose Try again reads Module 4 again, and whose Go back
   * goes to the lessons, where the gate brings the child back to finish.
   * Only `sat` and the server's `absent` (no bank) go on to Complete.
   */
  if (index === 3 && probeFailed) {
    return (
      <ErrorScreen
        retry={() => {
          setProbeFailed(false);
          setProbeTries((n) => n + 1);
        }}
        onBack={() => router.replace(LESSONS)}
      />
    );
  }

  if (index === 3) {
    return (
      <Letterbox>
        <QuestSegments.Provider value={segments}>
          <DomainProbeStep
            key={probeTries}
            stretchFirst
            track={profiling.trackEvent}
            onDone={(outcome) => {
              if (outcome === "failed") {
                setProbeFailed(true);
                return;
              }
              if (outcome !== "sat") setSegments(ONBOARDING_MODULES.length - 1);
              advance();
            }}
          />
        </QuestSegments.Provider>
      </Letterbox>
    );
  }

  /*
   * PROFILING COMPLETE, after Module 4 as design draws it (31 IA: "Module 4 ·
   * Domain Probe → completes → Profiling Complete"). Its copy claims no write
   * (SCRUM-180), and its `saved` stays null: the server's gate, not this
   * screen, says whether onboarding is finished.
   */
  if (index === 4) {
    return (
      <Letterbox>
        <QuestSegments.Provider value={segments}>
          <ProfilingIntro mode="complete" onContinue={advance} />
        </QuestSegments.Provider>
      </Letterbox>
    );
  }

  return <YoureInStep go={(to) => router.push(to)} track={trackEvent} />;
}

/**
 * "You're In" — the hand-off out of onboarding straight into the first lesson
 * (Product Arch B.2: land in a lesson, never an empty dashboard). B.2 asks us
 * to land them in a lesson; it does not ask us to invent one, and
 * `useNextLessonHref` is where that is decided.
 *
 * ITS OWN COMPONENT SO THE LESSON IS READ WITH A SESSION. The read sat at the
 * top of the sequence, which mounts before the account exists: with no token
 * `useLiveQuery` returns early, and nothing re-ran it when PIN creation stored
 * one. So every child went to the Lessons tab, never their first lesson.
 * Mounted here, after the account is made, the dashboard read goes out at the
 * start of the celebration and has its whole hold to land.
 */
function YoureInStep({
  go,
  track,
}: {
  go: (to: string) => void;
  track: TrackEvent;
}) {
  const firstLesson = useNextLessonHref();
  return (
    <YoureInScreen
      onDone={() => {
        /*
         * THROUGH THE CONSENT GATE, like every other door. This pushed the
         * first lesson directly - so a child who joined by link, class code or
         * school code was never checked, and one the server holds went
         * straight into a lesson. `enterFirstLesson` opens the lesson, or
         * a hold for a held child - and for one whose consent could not be
         * read, since a check that cannot complete does not open the door
         * (D69).
         */
        // The run is over: the draft goes now, and not before (19 Oct) -
        // and this tab remembers whose run it was, so Back from the first
        // lesson routes them on, signed in, and nobody else.
        markRunFinished(getSession()?.userId);
        clearOnboardingDraft();
        void enterFirstLesson(firstLesson, go);
      }}
      track={track}
    />
  );
}
