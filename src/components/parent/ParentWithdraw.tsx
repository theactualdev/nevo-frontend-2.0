"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { ApiError } from "@/lib/api/client";
import { withdrawLinksApi, type WithdrawLink } from "@/lib/api/withdrawLinks";
import { TryAgain } from "./TryAgain";
import {
  BODY,
  CARD,
  Footer,
  H3,
  NOTE,
  PRIMARY,
  QUIET,
  RESTORE_LINE,
  Shell,
  withdrawalSentence,
} from "./ParentDataManagement";

/**
 * THE WITHDRAW LINK'S PAGE (L40 / T20; Lydia 25 Nov and 2 Dec, L133): a link
 * that withdraws one consent - seven days, single use, recorded against that
 * consent - on GET/POST /consents/withdraw-links/{token} only. The consent
 * link's own rights route withdraws with no check on who gave the consent
 * (S89, open), so this page never touches it.
 *
 * NO FRAME DRAWS IT, so every word is one D01c already says, in Lydia's
 * copy-pass and 9 Nov wording:
 *  - usable: D01c's Withdraw card ("Withdraw Consent", her line for before
 *    withdrawing, "Keep active" / "Withdraw consent").
 *  - withdrawn here: D01c's suspended card ("{child}'s account is suspended",
 *    the dated line, her restore line) with the emailed link's Sign in route
 *    and no Restore (Lydia, 9 Nov, item 7: restore stays signed-in only).
 *  - used, expired, already withdrawn, or unknown: "This link is no longer
 *    active" and "Contact your child's school." - true in all four; any more
 *    would need words no frame has (L157).
 *  - a consent that doesn't stop access (camera, offline_storage,
 *    cross_border_transfer): no words name it, before or after. Its withdrawn
 *    card says nothing about restoring - the account offers no Restore for
 *    those (D01c draws it only for a suspended child) - so it draws only its
 *    heading until Lydia gives the words (L156, held with L108).
 *
 * REDUCED (S77): the read carries no school name or contact and no
 * `parentAccountReady`, so the footer names no school, and the restore line
 * is the one the emailed consent link already shows.
 */

type Phase =
  | { kind: "loading" }
  | { kind: "failed" }
  | { kind: "gone" }
  | { kind: "ready"; link: WithdrawLink }
  | { kind: "withdrawn"; link: WithdrawLink };

/** The server's word for a child it has no name for. */
const NO_NAME = "your child";

/**
 * As D01c does it: the name as the server sends it mid-sentence, and only a
 * sentence's first letter lifted - never "suspend Your child's access".
 */
function sentenceCase(s: string): string {
  return s ? s.charAt(0).toUpperCase() + s.slice(1) : s;
}

export function ParentWithdraw({ token }: { token: string }) {
  const [phase, setPhase] = useState<Phase>({ kind: "loading" });
  const [attempt, setAttempt] = useState(0);
  const [sending, setSending] = useState(false);
  const [sendFailed, setSendFailed] = useState(false);

  useEffect(() => {
    let alive = true;
    withdrawLinksApi
      .read(token)
      .then((link) => {
        if (alive) setPhase({ kind: "ready", link });
      })
      .catch((e: unknown) => {
        if (!alive) return;
        setPhase(e instanceof ApiError && e.status === 404 ? { kind: "gone" } : { kind: "failed" });
      });
    return () => {
      alive = false;
    };
  }, [token, attempt]);

  const withdraw = async () => {
    setSending(true);
    setSendFailed(false);
    try {
      const link = await withdrawLinksApi.withdraw(token);
      setPhase({ kind: "withdrawn", link });
    } catch (e) {
      // Used, expired or withdrawn meanwhile (409/410), or gone (404): the
      // page reads the link again and shows what is now true.
      if (e instanceof ApiError && (e.status === 409 || e.status === 410 || e.status === 404)) {
        setPhase({ kind: "loading" });
        setAttempt((a) => a + 1);
      } else {
        setSendFailed(true);
      }
    } finally {
      setSending(false);
    }
  };

  if (phase.kind === "loading") {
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

  if (phase.kind === "failed") {
    return (
      <Shell>
        <div className={CARD}>
          <h1 className={H3}>We couldn&rsquo;t load this just now</h1>
          <TryAgain
            onClick={() => {
              setPhase({ kind: "loading" });
              setAttempt((a) => a + 1);
            }}
          />
        </div>
        <Footer school={null} />
      </Shell>
    );
  }

  if (phase.kind === "gone" || (phase.kind === "ready" && phase.link.state !== "usable")) {
    return (
      <Shell>
        <div className={CARD}>
          <h1 className={H3}>This link is no longer active</h1>
          <p className={BODY}>Contact your child&rsquo;s school.</p>
        </div>
        <Footer school={null} />
      </Shell>
    );
  }

  const child = phase.link.studentFirstName?.trim() || NO_NAME;
  const childLead = sentenceCase(child);

  if (phase.kind === "withdrawn") {
    return (
      <Shell>
        <div className={CARD}>
          {phase.link.stopsAccess ? (
            <>
              <h1 className={H3}>{`${childLead}’s account is suspended`}</h1>
              <p className={BODY}>{withdrawalSentence(phase.link.usedAt, childLead)}</p>
              <p className={BODY}>{RESTORE_LINE}</p>
              {/* The emailed link's route back (Lydia, 9 Nov, item 7): restore
                  is signed-in only, so the page offers sign-in, not Restore. */}
              <Link href="/parent-sign-in" className={`${QUIET} mt-4 block text-center`}>
                Sign in
              </Link>
            </>
          ) : (
            /* A consent that doesn't stop access: the account offers no
               Restore for it, so no restore line and no route there - only the
               heading until Lydia words it (L156). */
            <h1 className={H3}>Withdraw Consent</h1>
          )}
        </div>
        <Footer school={null} />
      </Shell>
    );
  }

  return (
    <Shell>
      <div className={CARD}>
        <h1 className={H3}>Withdraw Consent</h1>
        {/* Lydia's line for before withdrawing (copy pass, 7 Nov) - only for
            the consent that stops access, the one it is true of. */}
        {phase.link.stopsAccess ? (
          <p className={BODY}>
            {`This will suspend ${child}’s access straight away. You can restore it yourself later from your account.`}
          </p>
        ) : null}
        {/* "Keep active" changes nothing: it leaves for the parent's home
            (L157). Which button is navy waits on Lydia (L158). */}
        <Link href="/parent-portal" className={`${PRIMARY} block text-center`}>
          Keep active
        </Link>
        <button type="button" className={QUIET} disabled={sending} onClick={() => void withdraw()}>
          {sending ? "Withdrawing…" : "Withdraw consent"}
        </button>
        {sendFailed ? (
          <p role="alert" className={NOTE}>
            We couldn&rsquo;t send that just now. Nothing has changed - please try again in a moment.
          </p>
        ) : null}
      </div>
      <Footer school={null} />
    </Shell>
  );
}
