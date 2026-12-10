"use client";

import { useEffect, useState } from "react";
import { TryAgain } from "./TryAgain";
import { ApiError } from "@/lib/api/client";
import { parentApi, type ParentInvitation } from "@/lib/api/parent";
import {
  consentAlreadyGiven,
  consentWithdrawn,
  RESTORE_FROM_ACCOUNT,
  type ConsentAlreadyGivenDetail,
} from "@/lib/api/consentAlreadyGiven";
import { ParentConsent } from "./ParentConsent";
import { ParentDataManagement } from "./ParentDataManagement";
import { ConsentAlreadyGiven, ParentReturnOffer } from "./ParentReturn";
import { CrossBorderRequest } from "./CrossBorderRequest";

/**
 * The whole parent surface behind one tokenised link (SCRUM-80).
 *
 * A parent gets ONE link and taps it whenever they think of it - before
 * deciding, right after deciding, or six weeks later. So the route does not
 * decide what to show; the record does:
 *
 *   not_sent / pending  -> D01b, the consent request
 *   confirmed           -> D01c, data management
 *   withdrawn           -> D01c, which opens in its suspended state
 *
 * Backend made this possible on purpose: an already-decided link still
 * resolves rather than 404ing, precisely so "a parent who already decided
 * lands on the state of that decision, not on the question again". Asking a
 * parent to consent to something they already consented to - or worse,
 * something they already withdrew - would be the single worst bug this
 * surface could have.
 *
 * The read happens HERE and once. Both screens take the invitation as a prop
 * rather than fetching their own, so there is one request, one loading state,
 * and no window where the two disagree about the same record.
 */

type Phase = "loading" | "ready" | "gone" | "failed" | "given";

/** The server's word for a child it sends no name for (R9's 410 names none). */
const NO_NAME = "your child";

export function ParentPortal({ token }: { token: string }) {
  const [invitation, setInvitation] = useState<ParentInvitation | null>(null);
  const [phase, setPhase] = useState<Phase>("loading");
  /** Bumped by Try again, to read the link again. */
  const [attempt, setAttempt] = useState(0);
  /**
   * Past the return screen, to the data page, for this visit only. Nothing
   * is stored: the next open asks again (L101).
   */
  const [onward, setOnward] = useState(false);
  /** R9: a dead link whose every type was agreed - the 410's detail. */
  const [given, setGiven] = useState<ConsentAlreadyGivenDetail | null>(null);
  /** S90: the link died because consent was withdrawn, and the parent has an account. */
  const [restorable, setRestorable] = useState(false);
  /** L108's answer on its way, or not delivered. */
  const [crossBorder, setCrossBorder] = useState<"idle" | "sending" | "failed">("idle");

  useEffect(() => {
    let cancelled = false;
    parentApi
      .getInvitation(token)
      .then((inv) => {
        if (cancelled) return;
        setInvitation(inv);
        setPhase("ready");
      })
      .catch((e) => {
        if (cancelled) return;
        const already = consentAlreadyGiven(e);
        if (already) {
          setGiven(already);
          setPhase("given");
          return;
        }
        // S90: withdrawn, then the link died - the same dead end, never "try
        // again" (it read as a failed load), with L144's line if they have an account.
        const withdrawn = consentWithdrawn(e);
        if (withdrawn) {
          setRestorable(withdrawn.parentAccountReady);
          setPhase("gone");
          return;
        }
        // 404 covers unknown, revoked AND expired. All three are the same dead
        // end for a parent and have the same fix: the school issues a new link.
        setPhase(e instanceof ApiError && e.status === 404 ? "gone" : "failed");
      });
    return () => {
      cancelled = true;
    };
  }, [token, attempt]);

  const retry = () => {
    setPhase("loading");
    setAttempt((a) => a + 1);
  };

  if (phase === "loading") {
    return (
      <Shell>
        <span
          role="status"
          aria-label="Loading"
          className="mx-auto block size-[22px] rounded-full border-[2.5px] border-nevo-navy/20 border-t-nevo-navy motion-safe:animate-spin motion-safe:[animation-duration:800ms]"
        />
      </Shell>
    );
  }

  /*
   * A DEAD LINK, EVERYTHING AGREED (R9, a launch gap; S5, live b9142de). The
   * link expired, was replaced, or was used, and the server answers 410
   * `consent_already_given` - so the parent is never told to ask the school
   * for a new link for a consent they already gave. Ready to sign in: D01h,
   * whose route to the data page is sign-in now the link can't open it. Not
   * ready: D01e's offer, to set the account up with a code - with no "Not
   * now", since a dead link has nowhere on to go. The 410 names no child, so
   * both say "your child", the server's own word.
   */
  if (phase === "given" && given) {
    return given.parentAccountReady ? (
      <ConsentAlreadyGiven
        decidedAt={given.confirmedAt}
        onOpenData={() => window.location.assign("/parent-sign-in")}
      />
    ) : (
      <ParentReturnOffer token={token} child={NO_NAME} contact={given.parentContact} />
    );
  }

  if (phase === "gone" || !invitation) {
    return (
      <Shell>
        <div className="rounded-[14px] bg-nevo-cream-elevated px-[22px] py-5 shadow-[0_2px_8px_rgba(0,0,0,0.06)]">
          {/* A failed read, in Lydia's words (SCRUM-321): nothing about
              whether consent is recorded - unread, the page doesn't know.
              The dead link's line stops at contacting the school: it can't
              send a fresh link to a parent who consented or withdrew (S61's
              409s), and a 404 can't tell those from an expired one (4 Nov). */}
          <h1 className="text-[21px] font-semibold text-nevo-near-black">
            {phase === "failed"
              ? "We couldn’t load this just now"
              : "This link is no longer active"}
          </h1>
          {phase === "failed" ? null : (
            <p className="mt-3 text-[15px] leading-[1.6] text-nevo-near-black/68">
              It may have expired, been replaced by a newer one, or the school may have updated
              your details. Contact your child&rsquo;s school.
            </p>
          )}
          {/* L144: a withdrawn link, for a parent with an account (S90). */}
          {phase === "gone" && restorable ? (
            <p className="mt-3 text-[15px] leading-[1.6] text-nevo-near-black/68">
              {RESTORE_FROM_ACCOUNT}
            </p>
          ) : null}
          {phase === "failed" ? <TryAgain onClick={retry} /> : null}
        </div>
      </Shell>
    );
  }

  /*
   * L108, WIRED (S62 and S65, live b9142de). A link that asks ONLY
   * cross-border transfer, still undecided, is Lydia's own request - not
   * D01b, whose one button would grant a consent it never names. Its status
   * is its own type's now, so an agreed one reads `confirmed` and never comes
   * here again. "I agree" grants it; "Not now" records the decline (the link
   * stays usable, no account is made) and goes on to the data page; with
   * `declinedAt` set, the next open asks again in the same words.
   */
  const crossBorderOnly =
    invitation.consentTypes.length === 1 &&
    invitation.consentTypes[0] === "cross_border_transfer";
  if (crossBorderOnly && !onward && (invitation.status === "pending" || invitation.status === "not_sent")) {
    const answer = async (agree: boolean) => {
      setCrossBorder("sending");
      try {
        await parentApi.completeConsent(token, agree ? ["cross_border_transfer"] : []);
        setCrossBorder("idle");
        if (agree) setInvitation({ ...invitation, status: "confirmed", declinedAt: null });
        setOnward(true);
      } catch (e) {
        const already = consentAlreadyGiven(e);
        if (already) {
          setGiven(already);
          setPhase("given");
          return;
        }
        const withdrawn = consentWithdrawn(e);
        if (withdrawn) {
          setCrossBorder("idle");
          setRestorable(withdrawn.parentAccountReady);
          setPhase("gone");
          return;
        }
        setCrossBorder("failed");
      }
    };
    return (
      <CrossBorderRequest
        sending={crossBorder === "sending"}
        failed={crossBorder === "failed"}
        onAgree={() => void answer(true)}
        onNotNow={() => void answer(false)}
      />
    );
  }

  // Only an affirmative decision moves a parent off the consent request.
  // `not_sent` and `pending` both mean "not decided yet" - see `consents.ts`,
  // where the same distinction is the whole of design's SCRUM-80 ruling.
  const decided =
    invitation.status === "confirmed" || invitation.status === "withdrawn";

  /*
   * A CONFIRMED LINK OPENED AGAIN (L32, L101; S36 live 30 Nov). The server's
   * `parentAccountReady` now says whether this guardian can sign in today:
   *   false -> D01e's "Welcome back", with setup, for any such parent;
   *   true  -> D01h, "You've already given consent for this".
   * Either way the data page is one press on. Absent - an answer from before
   * S36 - the link goes straight to the data page, as it did. A withdrawal
   * opens the data page's suspended state, as before.
   */
  if (invitation.status === "confirmed" && !onward) {
    if (invitation.parentAccountReady === false) {
      return (
        <ParentReturnOffer
          token={token}
          child={invitation.studentFirstName}
          contact={invitation.parentContact}
          ageCheck={invitation.ageCheck}
          onNotNow={() => setOnward(true)}
        />
      );
    }
    if (invitation.parentAccountReady === true) {
      return (
        <ConsentAlreadyGiven decidedAt={invitation.decidedAt} onOpenData={() => setOnward(true)} />
      );
    }
  }

  return decided || (crossBorderOnly && onward) ? (
    <ParentDataManagement token={token} invitation={invitation} />
  ) : (
    <ParentConsent
      token={token}
      invitation={invitation}
      onAlreadyGiven={(detail) => {
        setGiven(detail);
        setPhase("given");
      }}
    />
  );
}

function Shell({ children }: { children: React.ReactNode }) {
  return (
    <main className="min-h-dvh bg-nevo-cream px-5 py-8 text-nevo-near-black">
      <div className="mx-auto w-full max-w-[560px]">{children}</div>
    </main>
  );
}
