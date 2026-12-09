"use client";

import Image from "next/image";
import Link from "next/link";
import { useState } from "react";
import { cn } from "@/lib/utils";
import { legalHref, markLegalOpenedFrom } from "@/lib/legal/returns";
import { ApiError, apiErrorCode, apiErrorMessage } from "@/lib/api/client";
import {
  parentApi,
  type ParentInvitation,
  type ParentRightType,
} from "@/lib/api/parent";

/**
 * D01c Parent Data Management (SCRUM-80).
 *
 * The one screen where a parent can change something consequential, and the
 * reason it exists is legal rather than product: NDPA 2023 s.31 requires a
 * direct route to review, object and withdraw.
 *
 * TONE IS PART OF THE SPEC. The frame note is explicit - withdrawal is "the
 * one consequential action", carried in soft violet and navy, NEVER red. A
 * parent exercising a lawful right is not doing something dangerous, and the
 * screen should not flinch at them. No alarm colours anywhere on this page.
 *
 * WHAT CHANGED 8 SEP. `GET /api/v1/consents/parent/{token}` now exists, so the
 * three things this page could not previously do all work:
 *
 *   - it names the child and their school, as the frame always intended
 *   - a parent who ALREADY withdrew arrives at the suspended state instead of
 *     being offered the withdrawal actions a second time
 *   - an objection carries the parent's words, because `reason` is persisted
 *     and the receipt confirms it with `reasonRecorded`
 *
 * The school's phone and email are nullable and null for most schools today -
 * they come from the billing contact - so every "contact your school" route
 * degrades to plain text rather than rendering a blank or a dead link.
 */

type Phase = "idle" | "sending" | "done" | "failed" | "gone";

/** Which action produced the current outcome, so the copy can match it. */
type Outcome = {
  right: ParentRightType;
  requestId: string;
  reasonRecorded: boolean;
  reasonGiven: boolean;
} | null;

export const CARD =
  "rounded-[14px] bg-nevo-cream-elevated px-[22px] py-5 shadow-[0_2px_8px_rgba(0,0,0,0.06)]";
export const H3 = "text-[16px] font-semibold text-nevo-near-black";
export const BODY = "mt-1.5 text-[14.5px] leading-[1.55] text-nevo-near-black/68";
export const NOTE =
  "mt-3.5 rounded-[10px] bg-nevo-violet/14 px-4 py-3 text-[14px] leading-[1.5] text-nevo-near-black/80";
export const PRIMARY =
  "mt-4 w-full rounded-[10px] bg-nevo-navy px-5 py-3 text-[15px] font-semibold text-nevo-cream transition-transform active:scale-[0.99] disabled:opacity-45 cursor-pointer disabled:cursor-not-allowed";
export const QUIET =
  "mt-2.5 w-full rounded-[10px] border border-nevo-navy/25 px-5 py-3 text-[15px] font-semibold text-nevo-navy transition-colors hover:bg-nevo-navy/5 cursor-pointer disabled:cursor-not-allowed disabled:opacity-45";

/*
 * D01c'S WITHDRAW CONFIRMATION (L158, Lydia 8 Dec, §25): the frame's - one
 * row ending right, "Keep Active" as plain text and "Withdraw Consent" the
 * navy button. Withdrawing should be as easy as giving it, and the parent
 * has already chosen Withdraw once. The data page and the withdraw link's
 * page both use these, so the two can't drift apart again.
 */
export const CONFIRM_ROW = "mt-4 flex flex-wrap justify-end gap-2.5";
export const KEEP_ACTIVE =
  "rounded-[10px] px-[18px] py-[11px] text-[13.5px] font-medium text-nevo-near-black transition-colors hover:bg-nevo-cream-elevated cursor-pointer disabled:cursor-not-allowed disabled:opacity-45";
export const WITHDRAW_NAVY =
  "rounded-[10px] bg-nevo-navy px-[18px] py-[11px] text-[13.5px] font-medium text-nevo-cream transition-transform active:scale-[0.99] cursor-pointer disabled:cursor-not-allowed disabled:opacity-45";

/*
 * D01c'S THREE ACTION CARDS (frames QA, 1 Dec): Request, Object and Withdraw
 * are bordered cards - radius 12, padding 16, no shadow (`cardStyle`; the
 * Withdraw card's border is navy-tinted, `cardWithdrawStyle`) - each led by a
 * 36px icon tile, with a 14/500 title and a 13px violet line under it. The
 * line is the readable violet (`nevo-violet-text`, 4.99:1 on this card), not
 * the frame's #9a9ccb, which measures 2.15:1 as text (see globals.css).
 */
const ACTION_CARD = "relative mt-3.5 rounded-xl border bg-nevo-cream-elevated p-4";
const ACTION_BORDER = "border-nevo-cream-inset";
const WITHDRAW_BORDER = "border-nevo-navy/20";
const ACTION_TITLE = "text-[14px] font-medium text-nevo-near-black";
const ACTION_LINE = "mt-[3px] text-[13px] leading-[1.45] text-nevo-violet-text";

/**
 * A data request's and an objection's confirmation (Lydia 19 Nov, L35,
 * approved by Olayinka). It replaced "You will receive
 * {child}'s data within 5 working days" and "We will respond within 48 hours
 * to the email address your school has for you": the server records the
 * request and the SCHOOL answers it, so a promised address and window
 * described something Nevo does not do.
 */
const REQUEST_RECORDED =
  "Your request has been recorded and sent to the school. They will reply to you directly.";

/**
 * What each card says BEFORE it is sent - Lydia's words (28 Nov, L93 for
 * L43): "Your request goes to the school, and they will reply to you
 * directly", in place of the passive, two-verb line built from L35's. They
 * used to promise a copy emailed to an address and a review within 48 hours -
 * what L35 took out of the confirmations. Once sent, the confirmation takes
 * its place, so a card never says both.
 */
const REQUEST_GOES_TO_SCHOOL = "Your request goes to the school, and they will reply to you directly.";

/**
 * The four transparency sections. Content is the parental-notice material
 * SCRUM-80 lists; counsel drafts the final wording, so this is deliberately
 * factual and free of framework names.
 */
const SECTIONS: { heading: string; body: (child: string) => string }[] = [
  {
    heading: "What Nevo collects",
    body: (c) =>
      `${sentenceCase(c)}’s name, their year group, and how they interact with each lesson - what they answer, how long they spend, and when they ask for help.`,
  },
  {
    heading: "How profiling works",
    body: (c) =>
      `Nevo adjusts each lesson to how ${c} is learning in the moment. It never stores a label or a diagnosis, and it never decides anything about ${c} on its own.`,
  },
  {
    heading: "Where data is processed",
    /*
     * THE FACTUAL HALF, KEPT TRUE (Lydia, 11 Nov, item 6; register row 11):
     * "corrected today rather than waiting for the rest of the line", and it
     * "cannot ship with a location to be confirmed in it".
     *
     * 19 Nov: the database moved to Render Postgres in Frankfurt (Teslim, 16
     * Nov; live /health `databaseHost` …frankfurt-postgres.render.com, read
     * 19 Nov 12:16Z), so "the United Kingdom (London)" was untrue. The
     * service that runs the lessons now runs on Heroku in a region not yet
     * known, so its clause is LEFT OUT until Teslim names it - never a guess.
     *
     * The website is "served from" Virginia, her words, "because a parent
     * should not have to think about servers". The LEGAL wording is today's,
     * untouched: the US adequacy clause stays on the United States, and
     * "Those transfers…" goes out as it stands - what it covers is counsel's.
     * No files clause. The AI provider, narration, email, the delivery
     * network and payments join the line once Teslim says where each runs.
     */
    body: () =>
      "Some processing happens outside Nigeria. The database is in Germany (Frankfurt). The website is served from the United States (Virginia), which has no adequacy decision from the NDPC. Those transfers are made under Standard Contractual Clauses.",
  },
  {
    heading: "How long data is kept",
    /*
     * LYDIA'S LINE, WORD FOR WORD (9 Nov, item 8; register row 1). Neither
     * "the school decides what happens next" nor the frame's "in line with
     * your school's data agreement" ships: both point at a retention control
     * that doesn't exist. It says both halves - access stops at once, nothing
     * is deleted at once - and "a limited period", not 180 days: that is a
     * scheduled purge date, not an expiry the restore route enforces. Nothing
     * in it implies anything can be brought back.
     */
    body: (c) =>
      `If you withdraw consent, ${c}’s access stops straight away. Their records are not deleted at once. They are kept for a limited period and then permanently deleted.`,
  },
];

/**
 * What the page says about a child and their school. A tokenised link's
 * invitation is one; a signed-in parent's reads make another (`ParentMyData`,
 * 14 Oct), so the page's words are one set, held exactly as counsel last
 * worded them.
 */
export type DataSubject = Pick<
  ParentInvitation,
  | "studentFirstName"
  | "schoolName"
  | "schoolPhone"
  | "schoolEmail"
  | "status"
  | "decidedAt"
> & {
  /** Named only on a tokenised link, which can be forwarded. */
  parentName?: string | null;
  /**
   * SCRUM-306: whether this parent may withdraw - the server's
   * `canWithdraw`, signed in or on a tokenised link (the token read carries
   * it since S89, live a5b5804, 9 Dec). When false the Withdraw Consent card
   * is ABSENT - the ruling says absent, not present and refused. Undefined
   * only from a server older than S89, and then the card shows as before; the
   * rights route refuses another guardian with a 403 either way.
   */
  canWithdraw?: boolean;
  /**
   * Signed in, after a withdrawal: whether this parent may give it back - the
   * server's `canWithdraw` on the withdrawn consents, the rule the restore
   * route asks too. Undefined on a tokenised link.
   */
  canRestore?: boolean;
  /**
   * Signed in, after a withdrawal: S44's `restorable` on the consent that
   * stopped access (`GET /parents/me/consents`). True: it can be given back.
   * False: past the point of restoring (L111). Undefined on a tokenised link,
   * whose read doesn't carry it - and restore is signed-in only there anyway.
   */
  restorable?: boolean;
};

/**
 * LYDIA'S WORDS (SCRUM-321, her D01c comment, 7 Nov). The page said only the
 * school could restore access - the opposite of what is true: the parent who
 * withdrew restores it from their own account, and the school can't.
 */
export const RESTORE_LINE =
  "If you change your mind, you can restore this yourself from your account. Your school cannot do it for you.";

/**
 * THE SERVER'S WORD FOR A CHILD IT HAS NO NAME FOR: the literal "your child"
 * (see `child` below).
 */
const NO_NAME = "your child";

/**
 * EVERY REQUEST BUTTON'S WORDS (Lydia, 1 Dec, L111): "Request {child}'s
 * data", lowercase "data" - it read "Data", D01c's heading case - and
 * "Request the data" only where the server has no name.
 */
export function requestDataLabel(child: string): string {
  const name = child.trim();
  return name && name.toLowerCase() !== NO_NAME
    ? `Request ${name}\u2019s data`
    : "Request the data";
}

/** Exercise one right; the page says what came back. */
export type ExerciseRight = (
  right: ParentRightType,
  reason?: string,
) => Promise<{ requestId: string; reasonRecorded: boolean }>;

/**
 * The invitation arrives as a PROP, read once by `ParentPortal`. This screen
 * used to fetch it itself, which was right when it was the only parent screen
 * and wrong as soon as D01b joined it: two components reading the same record
 * meant two requests, two loading states, and a window in which they could
 * disagree about whether consent had been given.
 */
export function ParentDataManagement({
  token,
  invitation,
  act,
  restore,
  notice = null,
  account = null,
}: {
  /** The tokenised link's, when the page was opened from one. */
  token?: string;
  invitation: DataSubject;
  /** A signed-in parent's own routes; without it, the link's. */
  act?: ExerciseRight;
  /**
   * Signed in only: give back a withdrawn consent. Resolves once the server
   * has; the caller reads the page again. The emailed link has no restore -
   * the server keeps it to the signed-in account on purpose.
   */
  restore?: () => Promise<void>;
  /** The server's own words about the last thing done, shown once. */
  notice?: string | null;
  /**
   * Signed in only: D01g's "Her account" facts for this child, from the
   * children read (S12) - the same for every guardian (L130).
   */
  account?: AccountFacts | null;
}) {
  const [open, setOpen] = useState<string | null>(null);
  const [phase, setPhase] = useState<Phase>("idle");
  const [outcome, setOutcome] = useState<Outcome>(null);
  const [confirming, setConfirming] = useState(false);
  const [reason, setReason] = useState("");
  /**
   * D01c's objection card opens on a tap (backlog 114): the frame draws it
   * closed, with the box only once the parent has chosen to object, and its
   * open state has no way to close it again. The words inside are unchanged -
   * they are request wording, counsel's.
   */
  const [objecting, setObjecting] = useState(false);
  /**
   * The server said this consent is another guardian's to withdraw (403,
   * SCRUM-306) - its own words, or its plainest. Trying again can't work, so
   * the card goes and this stands in its place.
   */
  const [notTheirs, setNotTheirs] = useState<string | null>(null);
  const [restoring, setRestoring] = useState<"idle" | "sending" | "failed">("idle");

  async function giveBack() {
    if (!restore) return;
    setRestoring("sending");
    try {
      await restore();
      setRestoring("idle");
    } catch (e) {
      const code = e instanceof ApiError ? apiErrorCode(e.detail) : null;
      if (
        code === "consent_decision_belongs_to_another_guardian" ||
        code === "consent_belongs_to_another_guardian"
      ) {
        setNotTheirs(
          (e instanceof ApiError ? apiErrorMessage(e.detail) : null) ??
            "Only the guardian who gave this consent can restore it.",
        );
        setRestoring("idle");
        return;
      }
      setRestoring("failed");
    }
  }

  async function exercise(right: ParentRightType) {
    const withReason = right === "object" ? reason : undefined;
    setPhase("sending");
    try {
      const res = act
        ? await act(right, withReason)
        : await parentApi.exerciseRight(token ?? "", right, withReason);
      setOutcome({
        right,
        requestId: res.requestId,
        reasonRecorded: res.reasonRecorded,
        reasonGiven: Boolean(withReason?.trim()),
      });
      setPhase("done");
    } catch (e) {
      const code = e instanceof ApiError ? apiErrorCode(e.detail) : null;
      if (
        code === "consent_decision_belongs_to_another_guardian" ||
        code === "consent_belongs_to_another_guardian"
      ) {
        setNotTheirs(
          (e instanceof ApiError ? apiErrorMessage(e.detail) : null) ??
            "Only the guardian who gave this consent can withdraw it.",
        );
        setConfirming(false);
        setPhase("idle");
        return;
      }
      // "This link is no longer active" is about a link; signed in, there is none.
      setPhase(!act && e instanceof ApiError && e.status === 404 ? "gone" : "failed");
    }
  }

  // No loading state here any more - `ParentPortal` owns the read and does not
  // render this screen until it has one. `gone` survives, because a link can
  // still be revoked BETWEEN opening the page and tapping an action.
  if (phase === "gone") {
    return (
      <Shell>
        <div className={CARD}>
          <h2 className={H3}>This link is no longer active</h2>
          <p className={BODY}>
            {/* No "fresh link": the school can't resend to a parent who
                consented or withdrew (S61's 409s; Lydia, 4 Nov). */}
            It may have expired, been replaced by a newer one, or the school may
            have updated your details. Contact your child&rsquo;s school.
          </p>
        </div>
        <Footer school={invitation} />
      </Shell>
    );
  }

  // TWO FORMS, because the backend can legitimately send the literal string
  // "your child" - it does that when the school never entered a first name,
  // which is real in the data. A `??` fallback does not help: the field is
  // always present, so the literal flows straight into whatever sentence it
  // lands in. Mid-sentence that reads correctly; at the head of a heading it
  // renders "your child's Data on Nevo" with a lowercase y.
  const child = invitation.studentFirstName;
  const childLead = sentenceCase(child);
  // Suspended on ARRIVAL as well as after the act. A parent who withdrew last
  // week must not be shown the withdrawal actions again.
  const suspended =
    invitation.status === "withdrawn" ||
    (phase === "done" && outcome?.right === "withdraw_consent");

  /*
   * Signed in as a guardian who isn't the one who gave it (SCRUM-306): they
   * didn't withdraw it, and they can't restore it - so neither "You withdrew"
   * nor Lydia's restore line is true for them.
   */
  const notTheirsToRestore = invitation.canRestore === false;
  /*
   * PAST THE POINT OF RESTORING (Lydia, 1 Dec, L111): her heading, line and
   * button, on the server's word alone (S44's `restorable: false`) - so
   * nothing draws it until that is sent. True for any guardian, so it is
   * shown to all: no one can restore it now. Its one action is the request,
   * so the request row below it is not drawn as well.
   */
  const pastRestoring = invitation.restorable === false;

  if (suspended && pastRestoring) {
    const requested = outcome?.right === "request_data" && phase === "done";
    return (
      <Shell>
        {notice ? (
          <p role="status" className={NOTE}>
            {notice}
          </p>
        ) : null}
        <div className={CARD} data-past-restoring>
          <h2 className={H3}>This can&rsquo;t be undone now</h2>
          <p className={BODY}>
            The window for restoring {child}&rsquo;s data has passed. If you need a
            copy of what Nevo still holds, you can ask for it.
          </p>
          {requested ? (
            <p role="status" className={NOTE}>
              {REQUEST_RECORDED}
            </p>
          ) : (
            <button
              type="button"
              className={PRIMARY}
              disabled={phase === "sending"}
              aria-busy={phase === "sending" || undefined}
              onClick={() => void exercise("request_data")}
            >
              {phase === "sending" ? "Sending…" : requestDataLabel(child)}
            </button>
          )}
        </div>
        <Footer school={invitation} />
      </Shell>
    );
  }

  if (suspended) {
    return (
      <Shell>
        {notice ? (
          <p role="status" className={NOTE}>
            {notice}
          </p>
        ) : null}
        <div className={CARD}>
          <h2 className={H3}>{childLead}&rsquo;s account is suspended</h2>
          {/* One expression rather than text-expression-text. Not for spacing -
              JSX strips newline-adjacent whitespace around an expression, so
              that form joins cleanly; I checked by reintroducing it. The reason
              is that the date has THREE states, not two: absent, valid, and
              present-but-unparseable. Interpolating on `decidedAt` being truthy
              gets the third wrong, emitting " on " with nothing in it and
              rendering "You withdrew consent on , so ...". Composing the whole
              sentence from the FORMATTED value collapses that to two states. */}
          {notTheirsToRestore ? (
            // Lydia's 10 (copy pass, 7 Nov).
            <p className={BODY}>
              {childLead}&rsquo;s consent has been withdrawn, so they can&rsquo;t use Nevo
              at the moment. The adult who gave that consent is the only one who can
              restore it.
            </p>
          ) : (
            <>
              <p className={BODY}>
                {withdrawalSentence(invitation.decidedAt, childLead)}
              </p>
              <p className={BODY}>{RESTORE_LINE}</p>
              {/*
                * THE EMAILED LINK (Lydia, 9 Nov, item 7): restore stays
                * signed-in only - links can be old, and forwarded to someone
                * the consent was never given by. So the link page keeps the
                * "from your account" line, no Restore, and a route to sign in.
                */}
              {token && !restore ? (
                <Link href="/parent-sign-in" className={`${QUIET} block text-center`}>
                  Sign in
                </Link>
              ) : null}
              {/* S44: "give permission again" only when this parent may
                  (canRestore, the withdrawn consents' canWithdraw) AND the
                  server says it still can be (restorable) - never on the
                  field's absence. */}
              {restore && !notTheirs && invitation.restorable === true ? (
                <>
                  {/*
                    * D01c (design 928cf30): restoring is consenting AGAIN,
                    * not an undo - so the same four terms the page shows are
                    * shown again, then one press. No deadline and no date:
                    * the purge is a scheduled job, and a date would be wrong
                    * both ways.
                    */}
                  <div className="mt-4 rounded-[10px] bg-nevo-cream px-4 py-3.5">
                    <p className="m-0 text-[14px] font-semibold text-nevo-near-black">
                      What you are agreeing to again
                    </p>
                    <div className="mt-2.5 flex flex-col gap-2.5">
                      {SECTIONS.map((s) => (
                        <div key={s.heading}>
                          <p className="m-0 text-[13.5px] font-semibold text-nevo-near-black/80">
                            {s.heading}
                          </p>
                          <p className="m-0 mt-0.5 text-[13.5px] leading-[1.5] text-nevo-near-black/68">
                            {s.body(child)}
                          </p>
                        </div>
                      ))}
                    </div>
                  </div>
                  <p className={BODY}>Restoring puts {child}&rsquo;s access back.</p>
                  <button
                    type="button"
                    className={PRIMARY}
                    disabled={restoring === "sending"}
                    onClick={() => void giveBack()}
                  >
                    {restoring === "sending" ? "Restoring…" : "Restore consent"}
                  </button>
                </>
              ) : null}
              {notTheirs ? (
                <p role="alert" className={NOTE}>
                  {notTheirs}
                </p>
              ) : null}
              {restoring === "failed" ? (
                <p role="alert" className={NOTE}>
                  We couldn&rsquo;t send that just now. Nothing has changed - please
                  try again in a moment.
                </p>
              ) : null}
            </>
          )}
        </div>
        <RequestDataRow
          child={child}
          sending={phase === "sending"}
          done={outcome?.right === "request_data" && phase === "done"}
          onRequest={() => void exercise("request_data")}
          // Kept deliberately: the right of access SURVIVES withdrawal of
          // consent, and the frame says so in as many words - to the parent
          // who withdrew. A guardian who didn't (`notTheirsToRestore`, as the
          // heading above) is told they withdrew by it, so for them it says
          // nothing: no frame draws their words, and none are invented.
          line={
            notTheirsToRestore
              ? null
              : "You keep this right even after withdrawing consent."
          }
        />
        <Footer school={invitation} />
      </Shell>
    );
  }

  return (
    <Shell>
      {notice ? (
        <p role="status" className={`${NOTE} mt-0 mb-3.5`}>
          {notice}
        </p>
      ) : null}
      <div className={CARD}>
        <h1 className="text-[21px] font-semibold tracking-[-0.015em] text-nevo-near-black">
          {/* D01c: "Amara's Data on Nevo", title case like every card
              title under it. */}
          {childLead}&rsquo;s Data on Nevo
        </h1>
        {/* D01c's line under the title (backlog 112), where this page
            used to write its own two sentences and an undrawn "This link was
            sent to {parent}." */}
        {invitation.schoolName?.trim() ? (
          <p className="mt-1 text-[14px] text-nevo-violet-text">
            Enrolled by {invitation.schoolName}
          </p>
        ) : null}
      </div>

      <div className="mt-3.5 overflow-hidden rounded-[14px] bg-nevo-cream-elevated shadow-[0_2px_8px_rgba(0,0,0,0.06)]">
        {SECTIONS.map((s, i) => {
          const isOpen = open === s.heading;
          return (
            <div
              key={s.heading}
              className={i > 0 ? "border-t border-nevo-near-black/8" : ""}
            >
              <button
                type="button"
                aria-expanded={isOpen}
                onClick={() => setOpen(isOpen ? null : s.heading)}
                className="flex w-full cursor-pointer items-center justify-between px-[22px] py-4 text-left"
              >
                <span className="text-[15px] font-medium text-nevo-near-black">
                  {s.heading}
                </span>
                <span
                  aria-hidden
                  className="text-nevo-near-black/40 transition-transform"
                  style={{ transform: isOpen ? "rotate(180deg)" : undefined }}
                >
                  <svg
                    width="16"
                    height="16"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2.2"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  >
                    <path d="M6 9l6 6 6-6" />
                  </svg>
                </span>
              </button>
              {isOpen && (
                <p className="px-[22px] pb-4 text-[14.5px] leading-[1.6] text-nevo-near-black/70">
                  {s.body(child)}
                </p>
              )}
            </div>
          );
        })}
      </div>

      {account ? <AccountCard child={childLead} facts={account} /> : null}

      <RequestDataRow
        child={child}
        sending={phase === "sending"}
        done={outcome?.right === "request_data" && phase === "done"}
        onRequest={() => void exercise("request_data")}
        line={REQUEST_GOES_TO_SCHOOL}
      />

      <div className={cn(ACTION_CARD, ACTION_BORDER)}>
        {/*
          * ONE BUTTON BY THIS NAME AT A TIME. Closed, the card's title is the
          * disclosure (aria-expanded, as D01c's row opens on a tap). Open, the
          * title is only a heading again - the frame's open card has no way to
          * close it - so a screen reader meets "Object to processing" once,
          * on the button that sends. Both names are the frame's and the page's
          * own; no new words.
          */}
        <ActionHead
          icon="flag"
          title="Object to Processing"
          line={
            outcome?.right === "object" && phase === "done"
              ? null
              : `Tell us your concern. ${REQUEST_GOES_TO_SCHOOL}`
          }
          control={
            objecting || (outcome?.right === "object" && phase === "done")
              ? undefined
              : { onClick: () => setObjecting(true), expanded: false }
          }
        />
        {outcome?.right === "object" && phase === "done" ? (
          <p className={NOTE}>
            {/* Lydia, 19 Nov (L35): the objection's confirmation too. */}
            {REQUEST_RECORDED}
            {/* The contract answers "did my words go anywhere". If it says no,
                say no - promising a recorded concern that was dropped is the
                exact failure this textarea was withheld for. */}
            {outcome.reasonGiven && !outcome.reasonRecorded
              ? // Lydia 25 Nov (L44): the school replies, so "when they reply".
                " We could not attach your note to this request, so please repeat it when they reply."
              : ""}
          </p>
        ) : objecting ? (
          <>
            <label
              htmlFor="objection-reason"
              className="mt-3.5 block text-[14px] font-medium text-nevo-near-black/80"
            >
              Describe your concern{" "}
              <span className="font-normal text-nevo-near-black/68">
                (optional)
              </span>
            </label>
            <textarea
              /* Opened by the parent's own tap, so the box takes the focus -
                 where the toggle they pressed was. */
              autoFocus
              id="objection-reason"
              value={reason}
              maxLength={2000}
              rows={4}
              onChange={(e) => setReason(e.target.value)}
              className="mt-1.5 w-full resize-y rounded-[10px] border border-nevo-navy/20 bg-nevo-cream px-3.5 py-2.5 text-[15px] leading-[1.5] text-nevo-near-black outline-none focus:border-nevo-navy/45"
            />
            <button
              type="button"
              className={PRIMARY}
              disabled={phase === "sending"}
              onClick={() => void exercise("object")}
            >
              {phase === "sending" ? "Sending…" : "Object to processing"}
            </button>
          </>
        ) : null}
      </div>

      {invitation.canWithdraw === false ? null : notTheirs ? (
        <p role="alert" className={NOTE}>
          {notTheirs}
        </p>
      ) : (
      <div className={cn(ACTION_CARD, WITHDRAW_BORDER)}>
        {/*
          * D01c DRAWS THIS AS A ROW, like Object to Processing: the title and
          * a chevron, the whole card opening on a tap. It carried a button of
          * its own as well, which the frame never drew. Same disclosure as the
          * objection card above - closed, the title is the button; open, it
          * is a heading again and "Withdraw Consent" is only the one that acts.
          */}
        <ActionHead
          icon="shieldOff"
          title="Withdraw Consent"
          line={
            confirming
              ? null
              : `This will immediately suspend ${child}\u2019s access to Nevo.`
          }
          control={
            confirming ? undefined : { onClick: () => setConfirming(true), expanded: false }
          }
        />
        {!confirming ? null : (
          <>
            {/* Lydia's line for before withdrawing (copy pass, 7 Nov). */}
            <p className={BODY}>
              This will suspend {child}&rsquo;s access straight away. You can restore it
              yourself later from your account.
            </p>
            {/* L158: the frame's, Keep Active plain and Withdraw Consent navy. */}
            <div className={CONFIRM_ROW}>
              <button
                type="button"
                className={KEEP_ACTIVE}
                disabled={phase === "sending"}
                onClick={() => setConfirming(false)}
              >
                Keep Active
              </button>
              <button
                type="button"
                className={WITHDRAW_NAVY}
                disabled={phase === "sending"}
                onClick={() => void exercise("withdraw_consent")}
              >
                {phase === "sending" ? "Withdrawing…" : "Withdraw Consent"}
              </button>
            </div>
          </>
        )}
      </div>
      )}

      {phase === "failed" && (
        <p role="alert" className={NOTE}>
          We couldn&rsquo;t send that just now. Nothing has changed - please try
          again in a moment.
        </p>
      )}

      <Footer school={invitation} />
    </Shell>
  );
}

/**
 * Capitalise a leading word without touching the rest.
 *
 * Deliberately NOT a general title-caser: a real first name arrives already
 * cased ("Amara"), and forcing case on it would mangle names like "de Souza".
 * This only lifts the first character, which is all a sentence-initial
 * position needs.
 */
/**
 * D01c's "Request My Child's Data" ROW (audit 30 Nov, parent-22) - in
 * Lydia's words, "Request {child}'s data" (L111, `requestDataLabel`): the card is
 * the control, with the chevron, as the frame draws it and as the Object row
 * beside it is - it was a navy button inside a card. One tap sends it, as the
 * frame's row does and the button did. Its line under the title is the
 * caller's (`line`), and once the request is recorded the row gives way to
 * Lydia's confirmation (19 Nov, L35): the server records it and the school
 * answers, so no address and no window are promised.
 */
function RequestDataRow({
  child,
  line,
  sending,
  done,
  onRequest,
}: {
  child: string;
  line: string | null;
  sending: boolean;
  done: boolean;
  onRequest: () => void;
}) {
  if (done) {
    return (
      <div className={cn(ACTION_CARD, ACTION_BORDER)}>
        <ActionHead icon="download" title={requestDataLabel(child)} />
        <p className={NOTE}>{REQUEST_RECORDED}</p>
      </div>
    );
  }
  return (
    <div className={cn(ACTION_CARD, ACTION_BORDER)}>
      {/* The whole card sends it, as D01c's row does. */}
      <ActionHead
        icon="download"
        title={requestDataLabel(child)}
        line={line}
        control={{
          onClick: onRequest,
          disabled: sending,
          busy: sending,
          label: sending ? "Sending…" : undefined,
        }}
      />
    </div>
  );
}

type ActionIconKind = "download" | "flag" | "shieldOff";

/**
 * D01c's icon tiles, 36px at radius 10, the frame's own glyphs: navy-tinted
 * (`actionIcon`), and muted for Withdraw (`actionIconMuted`).
 */
function ActionIcon({ kind }: { kind: ActionIconKind }) {
  return (
    <span
      aria-hidden
      className={cn(
        "flex size-9 flex-none items-center justify-center rounded-[10px]",
        kind === "shieldOff"
          ? "bg-nevo-near-black/8 text-nevo-near-black/60"
          : "bg-nevo-navy/10 text-nevo-navy",
      )}
    >
      <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
        {kind === "download" ? (
          <>
            <path d="M12 3v12" />
            <path d="M7 11l5 5 5-5" />
            <path d="M5 21h14" />
          </>
        ) : kind === "flag" ? (
          <path d="M5 21V4h13l-2.5 4L18 12H5" />
        ) : (
          <>
            <path d="M20 12V5l-8-3-4 1.5" />
            <path d="M6 6l-2 .8V12c0 5 3.5 7.5 8 9 1.4-.5 2.7-1.1 3.7-1.9" />
            <path d="M3 3l18 18" />
          </>
        )}
      </svg>
    </span>
  );
}

/**
 * One action card's head, as D01c draws its rows: the icon tile, the title
 * with its line under it, and - while the card is a control - the chevron,
 * with the whole card pressable (the button's `after:` covers it). With no
 * `control` the title is only a heading, and the tile stays, as the frame's
 * open objection card keeps it.
 */
function ActionHead({
  icon,
  title,
  line = null,
  control,
}: {
  icon: ActionIconKind;
  title: string;
  line?: string | null;
  control?: {
    onClick: () => void;
    disabled?: boolean;
    busy?: boolean;
    /** A disclosure's state; absent on the request, which sends. */
    expanded?: boolean;
    /** What the button says, when not the title ("Sending…"). */
    label?: string;
  };
}) {
  return (
    <div className="flex items-center gap-[13px]">
      <ActionIcon kind={icon} />
      <div className="min-w-0 flex-auto">
        <h3 className={ACTION_TITLE}>
          {control ? (
            <button
              type="button"
              disabled={control.disabled}
              aria-busy={control.busy || undefined}
              aria-expanded={control.expanded}
              onClick={control.onClick}
              className="cursor-pointer text-left disabled:cursor-wait after:absolute after:inset-0 after:rounded-xl after:content-['']"
            >
              {control.label ?? title}
            </button>
          ) : (
            title
          )}
        </h3>
        {line ? <p className={ACTION_LINE}>{line}</p> : null}
      </div>
      {control ? (
        <span aria-hidden className="flex-none text-nevo-violet">
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <path d="M9 6l6 6-6 6" />
          </svg>
        </span>
      ) : null}
    </div>
  );
}

function sentenceCase(s: string): string {
  return s ? s.charAt(0).toUpperCase() + s.slice(1) : s;
}

/**
 * "3 September 2026". The year is kept: a withdrawal from a previous year
 * reading as a bare "3 September" would look like it happened days ago.
 * An unparseable value yields nothing rather than "Invalid Date".
 */
function formatDecided(iso: string): string {
  const d = new Date(iso);
  return Number.isNaN(d.getTime())
    ? ""
    : d.toLocaleDateString("en-GB", {
        day: "numeric",
        month: "long",
        year: "numeric",
      });
}

/**
 * D01c's words: "You withdrew consent on {date}. {Child} can no longer access
 * Nevo." - the child by name, not "they" (30 Nov audit, parent-29). Built as
 * one string so the sentences cannot drift apart. Falls back to the undated
 * sentence when `decidedAt` is null (a parent mid-decision) or unparseable -
 * saying WHEN is an improvement, not a precondition for telling them their
 * child is suspended.
 */
export function withdrawalSentence(decidedAt: string | null, child: string): string {
  const when = decidedAt ? formatDecided(decidedAt) : "";
  return when
    ? `You withdrew consent on ${when}. ${child} can no longer access Nevo.`
    : `You withdrew consent. ${child} can no longer access Nevo.`;
}

export function Shell({ children }: { children: React.ReactNode }) {
  return (
    <main className="min-h-dvh bg-nevo-cream px-5 py-8 text-nevo-near-black">
      <div className="mx-auto w-full max-w-[560px]">
        {/* D01c's wordmark, above the card (backlog 112). */}
        <Image
          src="/brand/nevo-wordmark.png"
          alt="Nevo"
          width={344}
          height={116}
          priority
          className="mb-[22px] h-5 w-auto"
        />
        {children}
      </div>
    </main>
  );
}

export function Footer({ school }: { school: DataSubject | null }) {
  // The school's own contact details are shown ONLY when they exist. They come
  // from the billing contact and are null for most schools, and a "call your
  // school" line with nothing after it is worse than not offering the route.
  const phone = school?.schoolPhone;
  const email = school?.schoolEmail;
  return (
    <div className="mt-7 pb-4 text-center text-[13px] leading-[1.6] text-nevo-near-black/68">
      {(phone || email) && (
        <p className="m-0 mb-1.5">
          {school?.schoolName}:{" "}
          {phone && (
            <a
              href={`tel:${phone.replace(/\s+/g, "")}`}
              className="font-medium text-nevo-navy underline underline-offset-2"
            >
              {phone}
            </a>
          )}
          {phone && email ? " · " : ""}
          {email && (
            <a
              href={`mailto:${email}`}
              className="font-medium text-nevo-navy underline underline-offset-2"
            >
              {email}
            </a>
          )}
        </p>
      )}
      <p className="m-0">
        Need help? Contact{" "}
        <a
          href="mailto:support@nevolearning.com"
          className="font-medium text-nevo-navy underline underline-offset-2"
        >
          support@nevolearning.com
        </a>
      </p>
      <p className="m-0 mt-1.5">
        You can also contact the Nigeria Data Protection Commission (NDPC) at{" "}
        <a
          href="https://ndpc.gov.ng"
          className="font-medium text-nevo-navy underline underline-offset-2"
          rel="noreferrer noopener"
          target="_blank"
        >
          ndpc.gov.ng
        </a>
      </p>
      {/* The portal's persistent Privacy & Terms link (backlog 116), on the
          link page and the signed-in page alike. */}
      <p className="m-0 mt-1.5">
        <Link
          href={legalHref("privacy", "parent-data")}
          onClick={() => markLegalOpenedFrom("parent-data")}
          className="font-medium text-nevo-navy underline underline-offset-2"
        >
          Privacy &amp; Terms
        </Link>
      </p>
    </div>
  );
}

/** D01g's account facts, as the children read sends them (S12). */
export interface AccountFacts {
  /** The child's account is active (`status: "active"`). */
  active: boolean;
  classNames: string[];
  /** S12's `lessonsOpen`, or null when the read did not send it. */
  lessonsOpen: boolean | null;
}

/**
 * D01g's "Her account" card - the child by name, never a pronoun - for every
 * guardian (Lydia, L130; S12 live 3 Dec). The frame's words are Account
 * "Active", the Class, Lessons "Open". Otherwise (L154, Lydia 8 Dec) Account
 * says "Not active" and Lessons "Not open": both stay true whatever the reason
 * - invited, deactivated, or consent not yet confirmed - so neither names one.
 * Lessons draws nothing when the read did not say.
 */
function AccountCard({ child, facts }: { child: string; facts: AccountFacts }) {
  const rows: { label: string; value: string }[] = [];
  rows.push({ label: "Account", value: facts.active ? "Active" : "Not active" });
  if (facts.classNames.length > 0) rows.push({ label: "Class", value: facts.classNames.join(", ") });
  if (facts.lessonsOpen !== null) {
    rows.push({ label: "Lessons", value: facts.lessonsOpen ? "Open" : "Not open" });
  }
  if (rows.length === 0) return null;
  return (
    <section
      aria-label={`${child}’s account`}
      className="mt-3.5 rounded-xl bg-nevo-cream-elevated px-[18px] py-4"
    >
      <h3 className="m-0 text-[11.5px] font-semibold tracking-[0.05em] text-nevo-near-black/68 uppercase">
        {`${child}’s account`}
      </h3>
      <dl className="m-0 mt-1.5">
        {rows.map((r, i) => (
          <div
            key={r.label}
            className={cn(
              "flex items-center justify-between gap-3 py-[13px]",
              i < rows.length - 1 && "border-b border-nevo-near-black/8",
            )}
          >
            <dt className="text-[14px] text-nevo-near-black/68">{r.label}</dt>
            <dd className="m-0 text-[14px] font-semibold text-nevo-near-black">{r.value}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}
