"use client";

import { useCallback, useEffect, useState } from "react";
import {
  SEAT_LIMIT_REACHED,
  adminActivationLink,
  teamApi,
  roleForScopes,
  type AdminTeam,
  type InvitedTeamMember,
  type TeamMember,
} from "@/lib/api/team";
import { ApiError, apiErrorCode, apiErrorMessage } from "@/lib/api/client";
import { activeLine } from "./teamLines";
import type { PermissionScope } from "@/lib/constants/permissions";
import { cn } from "@/lib/utils";
import { feedbackApi } from "@/lib/api/feedback";
import { CheckIcon, CloseIcon, PausedNote } from "../Roster/primitives";
import { useSetupGate } from "@/hooks";
import { useStillHere } from "@/hooks/useStillHere";
import { schoolApi } from "@/lib/api/school";
import { NoAccess, failureKind } from "../NoAccess";
import { getSession } from "@/lib/auth/session";
import { EditAccessPanel, ScopeChecklist } from "./EditAccess";
import { AdminLevelLine } from "./AdminLevelLine";
import { useSupportEmail } from "../SupportEmail";
import type { LearningSupportHolders } from "@/lib/api/learningSupport";
import { useLearningSupport } from "../LearningSupport/useLearningSupport";
import {
  LearningSupportLine,
  lastHolderAccessLine,
} from "../LearningSupport/LearningSupportLine";
import {
  LAST_LEARNING_SUPPORT_HOLDER,
  lastAdminHolder,
  lastAdminHolderAccessLine,
  refusedWith,
} from "@/lib/api/learningSupport";
import {
  FOUNDING_LOCK_LINE,
  seatWords,
  SCOPE_CATALOGUE,
  initialsFor,
  orderScopes,
  scopeName,
} from "./adminScopes";

/**
 * D03 Admin Team & Permissions - who can see and do what.
 *
 * Scopes are assigned one at a time; there are no bundled presets in v1, and
 * the scope names here are the same ones that appear wherever access is
 * described, which is why they live in one catalogue.
 *
 * Four states are drawn: the list, the invite panel, "just you so far" for a
 * new school, and the at-allowance state. A page-level loading and a
 * fetch-failure state are NOT drawn anywhere in the admin set - those two are
 * ours, and deliberately quiet.
 *
 * THE FOUNDING FLAG AND LAST-ACTIVE ARRIVED (backend, 8 Oct), and both used
 * to be listed here as missing. The founding admin wears D03's "Founding"
 * badge, their General Oversight renders locked with its reason, and every
 * row says when its admin was last seen in SCRUM-39's neutral words.
 *
 * REMOVING ACCESS IS REAL NOW. `POST /admin/team/{id}/deactivate` and
 * `/restore` landed with it - there was no way to take access away from an
 * admin who had left. SCRUM-39: "Calm confirm card. Language is about access
 * ending, not the person." The server refuses yourself, the last Oversight
 * admin, an SSO-managed team, and a restore past the seats - each with its
 * own message, which is shown as it stands.
 *
 * LEARNING SUPPORT IS ONE PERMISSION ON THE PERSON'S RECORD (SCRUM-247; D03b,
 * design 9d0ff6b): a toggle in their access sheet, where the "SENCo / Learning
 * Support" scope used to be ticked - the backend now gives and takes that
 * scope with the role. Your own row says whether you hold it, and offers
 * nothing to press. See `LearningSupportLine`.
 *
 * (Two more used to be listed. The SCHOOL NAME was never missing - the school
 * record this screen already reads for the band carries it - and the seat
 * allowance now follows that band. Editing an admin's access shipped on 30
 * Sep - see `EditAccess`.)
 */

const CARD = "rounded-xl bg-nevo-cream-elevated shadow-[0_2px_8px_rgba(0,0,0,0.06)]";

type Phase = "loading" | "ready" | "failed" | "denied";
/** "1 October 2026", or nothing when the date is unreadable. */
function longDate(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "soon";
  return d.toLocaleDateString("en-GB", {
    day: "numeric",
    month: "long",
    year: "numeric",
  });
}

type SendPhase = "idle" | "sending" | "sent";

function ScopePill({ label, locked = false }: { label: string; locked?: boolean }) {
  return (
    <span className="inline-flex items-center gap-1 rounded-full bg-nevo-violet/24 px-[11px] py-1 text-[11.5px] font-semibold text-nevo-navy">
      {locked ? (
        <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
          <rect x="5" y="11" width="14" height="10" rx="2" />
          <path d="M8 11V7a4 4 0 0 1 8 0v4" />
        </svg>
      ) : null}
      {label}
      {locked ? <span className="sr-only"> (locked)</span> : null}
    </span>
  );
}

function displayName(m: TeamMember): string {
  const full = [m.firstName, m.lastName].filter(Boolean).join(" ").trim();
  return full || m.email || "Invited admin";
}

export function AdminTeamView() {
  const [phase, setPhase] = useState<Phase>("loading");
  const [team, setTeam] = useState<TeamMember[]>([]);
  const [inviting, setInviting] = useState(false);
  /** The admin whose access is being edited, if any. */
  const [editing, setEditing] = useState<TeamMember | null>(null);
  /**
   * The allowance as the SERVER states it (8 Oct): limit, used, remaining,
   * overrides included. Null fields mean an older answer carried none, and
   * then nothing about seats is asserted.
   */
  const [seatInfo, setSeatInfo] = useState<Omit<AdminTeam, "members">>({
    seatLimit: null,
    seatsUsed: null,
    seatsRemaining: null,
  });
  /** D03 names the school - "can administer Brightgate Academy". */
  const [school, setSchool] = useState<string | null>(null);
  /** Who holds Learning Support; null asserts nothing about anyone. */
  const {
    holders: ls,
    setHolders: setLs,
    failed: lsFailed,
    retry: retryLs,
  } = useLearningSupport();
  const [me] = useState(() => getSession()?.userId ?? null);
  const mounted = useStillHere(); // A read that answers after this has gone sets nothing (check 21).

  useEffect(() => {
    schoolApi
      .get()
      .then((sc) => {
        if (mounted.current) setSchool(sc.name?.trim() || null);
      })
      .catch(() => {
        if (mounted.current) setSchool(null);
      });
  }, [mounted]);

  // No synchronous setState in the effect body (react-hooks/set-state-in-effect):
  // "loading" is already the initial state, so only a retry has to reset it.
  const fetchTeam = useCallback(() => {
    teamApi
      .list()
      .then(({ members, ...seats }) => {
        if (!mounted.current) return;
        setTeam(members);
        setSeatInfo(seats);
        setPhase("ready");
      })
      .catch((err: unknown) => {
        if (mounted.current) setPhase(failureKind(err));
      });
  }, [mounted]);

  useEffect(() => {
    fetchTeam();
  }, [fetchTeam]);

  const retry = () => {
    setPhase("loading");
    fetchTeam();
  };

  return (
    <div className="mx-auto w-full max-w-[1040px] px-[38px] py-[34px] xl:px-[52px] xl:py-11">
      <div className="mx-auto max-w-[820px]">
        {phase === "loading" && (
          <>
            <Heading count={null} />
            <div className={cn(CARD, "mt-6 h-[280px] animate-pulse")} />
          </>
        )}

        {phase === "denied" && <NoAccess what="the admin team" />}
        {phase === "failed" && (
          <>
            <Heading count={null} />
            {/* No frame draws this; kept quiet and recoverable. */}
            <div className={cn(CARD, "mt-6 px-[26px] py-7")}>
              <h3 className="text-[17px] font-semibold text-nevo-near-black">
                We couldn&rsquo;t load your admin team
              </h3>
              <p className="mt-2 max-w-[52ch] text-sm leading-[1.55] text-nevo-near-black/68">
                Nothing has changed - this is only about showing you the list.
                Try again in a moment.
              </p>
              <button
                type="button"
                onClick={retry}
                className="mt-5 h-[46px] cursor-pointer rounded-[10px] bg-nevo-navy px-5 text-sm font-semibold text-nevo-cream transition-[filter] hover:brightness-110 active:brightness-93"
              >
                Try again
              </button>
            </div>
          </>
        )}

        {phase === "ready" && team.length <= 1 && (
          <JustYou member={team[0]} school={school} ls={ls} onInvite={() => setInviting(true)} />
        )}

        {phase === "ready" && team.length > 1 && (
          <TeamList
            team={team}
            seats={seatInfo}
            school={school}
            onInvite={() => setInviting(true)}
            onEdit={setEditing}
            onChanged={fetchTeam}
            ls={ls}
          />
        )}
      </div>

      {/*
        * A DOCKED SHEET OVER THE LIST, not a page in its place.
        *
        * Inviting used to return the InvitePanel INSTEAD of this whole screen,
        * so the team an admin was looking at vanished the moment they pressed
        * Invite - and the seats line, which is the thing that decides whether
        * to invite at all, went with it. SCRUM-40's rule for the console is
        * that "sheets are reserved for a single focused action: assign,
        * invite, enrol, move", and an invite is exactly that.
        */}
      {inviting && (
        <InvitePanel
          atLimit={seatInfo.seatsRemaining !== null && seatInfo.seatsRemaining <= 0}
          seatLimit={seatInfo.seatLimit}
          onCancel={() => setInviting(false)}
          onSent={() => {
            setInviting(false);
            retry();
          }}
        />
      )}

      {editing && (
        <EditAccessPanel
          member={editing}
          name={displayName(editing)}
          ls={ls}
          lsFailed={lsFailed}
          onLsRetry={retryLs}
          // L107: who could take Learning Support over - the school's other
          // active administrators, never this person and never the viewer.
          lsCandidates={team
            .filter(
              (m) =>
                m.userId !== editing.userId &&
                m.userId !== me &&
                m.status.toLowerCase() === "active",
            )
            .map((m) => ({ userId: m.userId, name: displayName(m) }))}
          // The viewer's own level, from the same team read - the server's
          // word, and the server refuses anyone else (403) regardless.
          viewerSenior={team.some((m) => m.userId === me && m.accessLevel === "senior")}
          onLevel={(next) => {
            // Only the level: the sheet's ticked areas stay as the admin left them.
            setEditing((was) => (was ? { ...was, accessLevel: next.accessLevel ?? was.accessLevel } : was));
            fetchTeam();
          }}
          onLs={(next) => {
            setLs(next);
            // The senco scope moved with the role: the row's pills re-read.
            fetchTeam();
          }}
          onCancel={() => setEditing(null)}
          onSaved={() => {
            setEditing(null);
            retry();
          }}
        />
      )}
    </div>
  );
}

function Heading({ count, school = null }: { count: number | null; school?: string | null }) {
  return (
    <>
      <h2 className="text-[23px] font-semibold tracking-[-0.015em] text-nevo-near-black xl:text-[26px]">
        Admin Team
      </h2>
      {count !== null && (
        <p className="mt-1.5 text-[15.5px] leading-[1.55] text-nevo-near-black/68">
          {`${count} ${count === 1 ? "person" : "people"} can administer ${school ?? "this school"}`}
        </p>
      )}
    </>
  );
}

/**
 * At the allowance, in D03's terms: the seats are in use, and another is added
 * at no charge on request - which is made from the Admin Team page.
 */
function limitLine(limit: number | null): string {
  return `All ${limit === null ? "your" : seatWords(limit)} admin accounts are in use, so this invitation can't be sent yet. Request another account from the Admin Team page - it's added at no charge.`;
}

function SeatsLine({ used, seats }: { used: number; seats: number | null }) {
  return (
    <span className="text-[13px] text-nevo-near-black/68">
      {seats === null
        ? `${used} admin ${used === 1 ? "account" : "accounts"}`
        : `${used} of ${seats} admin accounts`}
    </span>
  );
}

function InviteButton({
  onClick,
  label = "Invite an admin",
}: {
  onClick: () => void;
  label?: string;
}) {
  // D24 / D01b: inviting pauses while setup is unfinished. The note is drawn
  // once under the heading rather than beside each of these.
  const { writesPaused } = useSetupGate();
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={writesPaused}
      className="h-[46px] shrink-0 cursor-pointer rounded-[10px] bg-nevo-navy px-5 text-sm font-semibold text-nevo-cream transition-[filter] hover:brightness-110 active:brightness-93 disabled:cursor-not-allowed disabled:opacity-55 disabled:hover:brightness-100"
    >
      {label}
    </button>
  );
}

function MemberRow({
  m,
  last,
  you = false,
  onEdit,
  onChanged,
  ls = null,
  me = null,
}: {
  m: TeamMember;
  last: boolean;
  /** The signed-in admin's own row - D03's grey "You" beside the name. */
  you?: boolean;
  /** Absent where this admin's access cannot be edited from here. */
  onEdit?: () => void;
  /** Access was removed or restored: the team is read again. */
  onChanged?: () => void;
  /** Who holds Learning Support, or null when that is not known. */
  ls?: LearningSupportHolders | null;
  me?: string | null;
}) {
  const name = displayName(m);
  const { writesPaused } = useSetupGate();
  const [confirming, setConfirming] = useState(false);
  const [working, setWorking] = useState(false);
  const [refusal, setRefusal] = useState<string | null>(null);
  const [now] = useState(() => Date.now());
  const seen = activeLine(m.lastActiveAt, now);

  const change = (write: (id: string) => Promise<unknown>) => {
    setWorking(true);
    setRefusal(null);
    write(m.userId)
      .then(() => {
        setConfirming(false);
        onChanged?.();
      })
      .catch((err: unknown) =>
        setRefusal(
          // SCRUM-248: deactivating the final Learning Support holder is
          // refused, and said as what happened and what to do.
          refusedWith(err, LAST_LEARNING_SUPPORT_HOLDER)
            ? lastHolderAccessLine(name)
            : (err instanceof ApiError && apiErrorMessage(err.detail)) ||
                "That didn't go through, and nothing has changed. Try again in a moment.",
        ),
      )
      .finally(() => setWorking(false));
  };
  /*
   * THE SPEC'S THREE STATES, NOT "ACTIVE OR NOT". This read anything other
   * than `active` as still-pending, so a DEACTIVATED admin wore the violet
   * "Invited" pill - telling the proprietor someone they had removed was on
   * their way in. The spec's enum is active | invited | deactivated; a status
   * outside it carries no pill rather than a guessed one.
   */
  const status = m.status.toLowerCase();
  const pending = status === "invited";
  const deactivated = status === "deactivated";
  return (
    <div className={cn(!last && "border-b border-nevo-near-black/7")}>
    <div className="flex items-center gap-[13px] px-[22px] py-[18px]">
      <span className="flex size-[38px] shrink-0 items-center justify-center rounded-full bg-nevo-navy/10 text-[12.5px] font-semibold text-nevo-navy">
        {initialsFor(name, m.email)}
      </span>
      <span className="flex min-w-0 flex-1 flex-col gap-1">
        <span className="flex items-center gap-2">
          <span className="truncate text-[15px] font-semibold text-nevo-near-black">
            {name}
          </span>
          {you ? (
            <span className="shrink-0 rounded-full bg-nevo-near-black/7 px-2 py-0.5 text-[10.5px] font-semibold text-nevo-near-black/68">
              You
            </span>
          ) : null}
          {m.founding ? (
            <span className="shrink-0 rounded-full bg-nevo-navy/12 px-2 py-0.5 text-[10.5px] font-semibold text-nevo-navy">
              Founding
            </span>
          ) : null}
        </span>
        {m.email && (
          <span className="truncate text-[13px] text-nevo-near-black/68">
            {m.email}
          </span>
        )}
        <span className="mt-0.5 flex flex-wrap gap-[6px]">
          {orderScopes(m.scopes).map((s) => (
            <ScopePill key={s} label={scopeName(s)} locked={Boolean(m.founding) && s === "oversight"} />
          ))}
          {m.scopes.length === 0 && (
            <span className="text-[12.5px] text-nevo-near-black/68">
              No access yet
            </span>
          )}
        </span>
        {/* Not for an invitation still open: there is nobody to hold it yet. */}
        {/* D03b: your own record is status only. Anyone else's is changed
            in their access sheet, beside their other permissions. */}
        {ls && you ? (
          <LearningSupportLine
            className="mt-2 max-w-[460px] rounded-[10px] bg-nevo-cream px-[15px] py-[11px]"
            person={{ userId: m.userId, name }}
            holders={ls}
            you
            me={me}
            canGive={false}
            canRemove={false}
            onChange={() => {}}
          />
        ) : null}
        {/* D03b: your own level is status only too - nobody promotes themselves. */}
        {you && m.accessLevel ? (
          <AdminLevelLine
            className="mt-1.5 max-w-[460px] rounded-[10px] bg-nevo-cream px-[15px] py-[11px]"
            person={{ userId: m.userId, name }}
            level={m.accessLevel}
            you
            canChange={false}
            onChange={() => {}}
          />
        ) : null}
      </span>
      {pending && (
        <span className="shrink-0 rounded-full bg-nevo-violet/24 px-[11px] py-1 text-[12px] font-semibold text-nevo-navy">
          Invited
        </span>
      )}
      {deactivated && (
        <span className="shrink-0 rounded-full bg-nevo-near-black/8 px-[11px] py-1 text-[12px] font-semibold text-nevo-near-black/68">
          Deactivated
        </span>
      )}
      {seen && !pending && !deactivated ? (
        <span className="shrink-0 text-[12.5px] text-nevo-near-black/68">{seen}</span>
      ) : null}
      {onEdit && !deactivated ? (
        <button
          type="button"
          onClick={onEdit}
          disabled={writesPaused}
          className="shrink-0 cursor-pointer text-[13.5px] font-semibold text-nevo-navy hover:underline disabled:cursor-not-allowed disabled:text-nevo-near-black/45 disabled:no-underline"
        >
          Edit access
        </button>
      ) : null}
      {/* Never on your own row, and never the founder's: their Oversight is
          the school's guarantee it cannot lock itself out. */}
      {onChanged && !you && !m.founding && !deactivated ? (
        <button
          type="button"
          onClick={() => {
            // L86: the school's only administrator holding Learning Support
            // keeps their access - said now, never asked to confirm first.
            // (The only holder at all is refused by the server, in its words.)
            if (ls && ls.holders.length > 1 && lastAdminHolder(ls, m.userId)) {
              setConfirming(false);
              setRefusal(lastAdminHolderAccessLine(name));
              return;
            }
            setRefusal(null);
            setConfirming((c) => !c);
          }}
          disabled={writesPaused || working}
          className="shrink-0 cursor-pointer text-[13.5px] font-semibold text-nevo-near-black/68 hover:underline disabled:cursor-not-allowed disabled:opacity-50 disabled:no-underline"
        >
          Remove access
        </button>
      ) : null}
      {onChanged && deactivated ? (
        <button
          type="button"
          onClick={() => change(teamApi.restore)}
          disabled={writesPaused || working}
          className="shrink-0 cursor-pointer text-[13.5px] font-semibold text-nevo-navy hover:underline disabled:cursor-not-allowed disabled:opacity-50 disabled:no-underline"
        >
          {working ? "Restoring…" : "Restore access"}
        </button>
      ) : null}
    </div>
      {m.founding ? (
        <p className="m-0 -mt-2 px-[22px] pb-4 pl-[73px] text-[12.5px] leading-[1.5] text-nevo-near-black/68">
          {FOUNDING_LOCK_LINE}
        </p>
      ) : null}
      {/* SCRUM-39's calm confirm card: about access ending, not the person. */}
      {confirming ? (
        <div className="mx-[22px] mb-4 rounded-[10px] bg-nevo-violet/[0.18] px-4 py-3">
          <p className="m-0 text-[13.5px] leading-[1.5] text-nevo-navy">
            {`${name} will no longer be able to open the admin areas. Their account stays, and nothing they set up is lost.`}
          </p>
          <div className="mt-3 flex gap-2.5">
            <button
              type="button"
              onClick={() => change(teamApi.deactivate)}
              disabled={working}
              className="cursor-pointer rounded-lg bg-nevo-navy px-4 py-2 text-[13.5px] font-semibold text-nevo-cream transition-[filter] hover:brightness-110 disabled:opacity-60"
            >
              {working ? "Removing…" : "Remove access"}
            </button>
            <button
              type="button"
              onClick={() => setConfirming(false)}
              className="cursor-pointer rounded-lg px-4 py-2 text-[13.5px] font-semibold text-nevo-near-black/70 transition-colors hover:bg-nevo-near-black/[0.06]"
            >
              Keep
            </button>
          </div>
        </div>
      ) : null}
      {refusal ? (
        <p role="status" className="m-0 mx-[22px] mb-4 text-[13px] leading-[1.5] text-nevo-near-black/70">
          {refusal}
        </p>
      ) : null}
    </div>
  );
}

function TeamList({
  team,
  seats,
  school,
  onInvite,
  onEdit,
  onChanged,
  ls,
}: {
  team: TeamMember[];
  /** The school's name, or null when its record could not be read. */
  school: string | null;
  /** The server's seat figures; null fields assert nothing. */
  seats: Omit<AdminTeam, "members">;
  onInvite: () => void;
  onEdit: (m: TeamMember) => void;
  onChanged: () => void;
  ls: LearningSupportHolders | null;
}) {
  /*
   * WHO CAN ADMINISTER, AND WHO USES A SEAT: everyone not deactivated. A
   * removed admin was counted in "N people can administer" and against the
   * allowance, so a school could be told its seats were full by people who
   * no longer have access.
   */
  const live = team.filter((m) => m.status.toLowerCase() !== "deactivated");
  /** The signed-in admin, whose own row is not editable here. */
  const [me] = useState(() => getSession()?.userId ?? null);
  const supportEmail = useSupportEmail();
  /*
   * The server's count decides, not ours: it knows the limit, overrides
   * included, and who it counts against it. Our own count of live members is
   * only the fallback for an answer that carried no seat figures.
   */
  const limit = seats.seatLimit;
  const used = seats.seatsUsed ?? live.length;
  const atAllowance =
    seats.seatsRemaining !== null
      ? seats.seatsRemaining <= 0
      : limit !== null && used >= limit;
  const [requested, setRequested] = useState<
    "idle" | "sending" | "sent" | "failed"
  >("idle");

  const requestAccount = () => {
    if (requested === "sending" || requested === "sent") return;
    setRequested("sending");
    feedbackApi
      .submit({
        type: "account_request",
        note: `Requesting an additional admin account. All ${limit ?? used} admin accounts are in use.`,
        // Ops' first question about any request is which screen it came from.
        context: "/admin/team",
      })
      .then(() => setRequested("sent"))
      .catch(() => setRequested("failed"));
  };

  return (
    <>
      <div className="flex items-start justify-between gap-6">
        <div className="min-w-0">
          <Heading count={live.length} school={school} />
        </div>
        {/*
          * THE ACTION STAYS, ALWAYS. At the seat allowance this button was
          * removed outright, so a school that had filled its seats had no path
          * to add anyone at all - and SCRUM-39 is explicit the other way: "At
          * zero remaining the invite action stays visible and routes to
          * Billing." The card below is the explanation, not a replacement for
          * the affordance; a control that vanishes teaches nothing.
          */}
        <InviteButton onClick={onInvite} />
      </div>

      <PausedNote className="mt-3" />

      <div className="mt-5 flex items-center justify-between gap-4">
        <SeatsLine used={used} seats={limit} />
      </div>

      {atAllowance && (
        <div className={cn(CARD, "mt-3 px-[26px] py-6")}>
          <h3 className="text-[16px] font-semibold text-nevo-near-black">
            {`All ${limit === null ? used : seatWords(limit)} admin accounts are in use`}
          </h3>
          <p className="mt-2 max-w-[60ch] text-sm leading-[1.6] text-nevo-near-black/68">
            {limit !== null
              ? `${school ?? "This school"} includes ${seatWords(limit)} admin accounts as standard. `
              : ""}
            Need another?
            We&rsquo;ll add it at no charge - just ask. Keeping the standing
            number small is a data-governance and security measure, not a
            billing one: the fewer accounts that can reach student data, the
            smaller the risk.
          </p>
          {/*
            * THIS BUTTON DID NOTHING. It was `<button type="button">` with no
            * onClick, no handler and no form anywhere in this file to catch a
            * submit - styled as the primary navy CTA, under copy promising
            * "we'll add it at no charge, just ask", and inert when asked. It
            * broke this console's own law, stated at `SettingsView.tsx`: a
            * screen that appears to act and does not is worse than one that
            * admits the control is not built.
            *
            * The old marker said "TODO(api): no endpoint requests an extra
            * account", which was true and beside the point. No BESPOKE
            * endpoint is needed: `POST /api/v1/feedback` is deployed,
            * consumed, and carries `context` so whoever triages it knows
            * which school and which screen. The ask is a sentence to a human,
            * not a seat mutation - nothing here should provision an account.
            */}
          <div className="mt-5 flex flex-wrap items-center gap-3">
            {requested === "sent" ? (
              <p className="m-0 flex items-center gap-2.5 text-sm font-semibold text-nevo-navy">
                <span className="flex size-[22px] flex-none items-center justify-center rounded-full bg-nevo-navy text-nevo-cream motion-safe:animate-nevo-pop">
                  <CheckIcon size={12} />
                </span>
                {/* L146's sibling (Lydia, 8 Dec) and §7: this ask reaches Nevo
                    as a feedback note, with no queue and nobody named to
                    answer it, so nothing says someone will be in touch. */}
                Asked. We have your request.
              </p>
            ) : (
              <>
                <button
                  type="button"
                  disabled={requested === "sending"}
                  onClick={requestAccount}
                  className="h-[46px] cursor-pointer rounded-[10px] bg-nevo-navy px-5 text-sm font-semibold text-nevo-cream transition-[filter] hover:brightness-110 active:brightness-93 disabled:cursor-not-allowed disabled:opacity-55 disabled:hover:brightness-100"
                >
                  {requested === "sending"
                    ? "Sending…"
                    : "Request another account"}
                </button>
                <span className="text-[13px] text-nevo-near-black/68">
                  {requested === "failed"
                    ? `That didn’t send. Nothing has changed — try again, or email ${supportEmail}.`
                    : "Added at no charge. Admin accounts are always free."}
                </span>
              </>
            )}
          </div>
        </div>
      )}

      <div className={cn(CARD, "mt-3 overflow-hidden")}>
        {team.map((m, i) => (
          <MemberRow
            key={m.userId}
            m={m}
            last={i === team.length - 1}
            you={m.userId === me}
            // Not your own row: taking your own Oversight away would lose the
            // page you are standing on. The founder's Oversight is locked in
            // the sheet itself - see `EditAccessPanel`.
            onEdit={m.userId === me ? undefined : () => onEdit(m)}
            onChanged={onChanged}
            ls={ls}
            me={me}
          />
        ))}
      </div>
    </>
  );
}

function JustYou({
  member,
  school,
  ls,
  onInvite,
}: {
  member: TeamMember | undefined;
  school: string | null;
  ls: LearningSupportHolders | null;
  onInvite: () => void;
}) {
  const [me] = useState(() => getSession()?.userId ?? null);
  return (
    <>
      <h2 className="text-[23px] font-semibold tracking-[-0.015em] text-nevo-near-black xl:text-[26px]">
        Admin Team
      </h2>
      <p className="mt-1.5 max-w-[60ch] text-[15.5px] leading-[1.55] text-nevo-near-black/68">
        It&rsquo;s just you for now &ndash; you have full oversight of{" "}
        {school ?? "this school"}.
      </p>

      {member && (
        <div className={cn(CARD, "mt-5 overflow-hidden")}>
          <MemberRow
            m={member}
            last
            you={member.userId === me}
            ls={ls}
            me={me}
          />
        </div>
      )}

      <div className={cn(CARD, "mt-4 px-[26px] py-7")}>
        <h3 className="text-[17px] font-semibold text-nevo-near-black">
          Share the load when you&rsquo;re ready
        </h3>
        <p className="mt-2 max-w-[60ch] text-sm leading-[1.6] text-nevo-near-black/68">
          Invite an IT lead, a SENCo or a finance colleague and give each
          exactly the access they need &ndash; one scope at a time. Nothing
          changes for you.
        </p>
        <div className="mt-5">
          <InviteButton onClick={onInvite} />
        </div>
      </div>
    </>
  );
}

function InvitePanel({
  atLimit,
  seatLimit,
  onCancel,
  onSent,
}: {
  /** The server says no seat is left: say so before anything is typed. */
  atLimit: boolean;
  seatLimit: number | null;
  onCancel: () => void;
  onSent: () => void;
}) {
  const [email, setEmail] = useState("");
  const [on, setOn] = useState<Set<PermissionScope>>(
    () => new Set(SCOPE_CATALOGUE.filter((s) => s.defaultOn).map((s) => s.scope)),
  );
  const [phase, setPhase] = useState<SendPhase>("idle");
  const [invited, setInvited] = useState<InvitedTeamMember | null>(null);
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState("");

  const count = on.size;
  const valid = /.+@.+\..+/.test(email.trim()) && count > 0 && !atLimit;

  /*
   * ONE WAY OUT, THREE DOORS: the close button, the backdrop and Escape, as
   * every other sheet in the console has them. There was no close button at
   * all, and the backdrop closed the panel even mid-send.
   *
   * Never while the invitation is being created - the write is in flight and
   * its answer carries the only copy of the activation link. And once it
   * exists, leaving is "Done": the list refreshes to show the new admin.
   */
  const close = () => {
    if (phase === "sending") return;
    if (phase === "sent") onSent();
    else onCancel();
  };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape" || phase === "sending") return;
      if (phase === "sent") onSent();
      else onCancel();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [phase, onSent, onCancel]);

  const send = () => {
    if (!valid || phase !== "idle") return;
    setError("");
    setPhase("sending");
    const scopes = [...on];
    teamApi
      .invite({ email: email.trim(), role: roleForScopes(scopes), scopes })
      .then((created) => {
        /*
         * KEEP THE RESPONSE. This was `.then(() => ...)`, discarding a 201
         * whose `invitationToken` is the ONLY way to build an activation
         * link - and then navigating away 1.4 seconds later, so the one copy
         * of it was gone before anybody could act on it. The same shape as the
         * bulk import's dropped join tokens, in its sibling surface.
         */
        setInvited(created);
        setPhase("sent");
      })
      .catch((err: unknown) => {
        setPhase("idle");
        // The server's refusal past the allowance is not a fault to retry.
        if (err instanceof ApiError && apiErrorCode(err.detail) === SEAT_LIMIT_REACHED) {
          setError(limitLine(seatLimit));
          return;
        }
        /*
         * A REFUSAL IS NOT A FAULT TO RETRY (the 2 Nov audit). The server says
         * why in plain words - "A user with this email already belongs to the
         * platform." (409 `team_member_exists`), "Student accounts cannot be
         * added to the admin team." (400 `invalid_admin_role`) - and trying
         * again would be refused the same way, so it says that instead.
         */
        if (
          err instanceof ApiError &&
          (err.status === 400 || err.status === 409) &&
          apiErrorCode(err.detail) &&
          apiErrorMessage(err.detail)
        ) {
          setError(apiErrorMessage(err.detail) as string);
          return;
        }
        /*
         * THE SYSTEM OWNS THE FAULT. "Check the address and try again" reads
         * as a correction to the admin, on a failure we have no reason to
         * attribute to them - the response that produced it says nothing about
         * the address. And it left the real question unanswered: whether the
         * four scopes they had just ticked are still there. They are.
         */
        setError(
          "That didn't send. What you typed and the access you chose are still here. Try again.",
        );
      });
  };

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end bg-nevo-near-black/28 backdrop-blur-[0.4px] motion-safe:animate-in motion-safe:fade-in-0 motion-safe:duration-200"
      onClick={close}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-busy={phase === "sending"}
        aria-label="Invite a new admin"
        onClick={(e) => e.stopPropagation()}
        className="h-full w-full max-w-[560px] overflow-y-auto bg-nevo-cream px-[38px] py-[34px] shadow-[0_0_48px_rgba(0,0,0,0.22)] motion-safe:animate-in motion-safe:slide-in-from-right motion-safe:duration-200"
      >
        <div className="flex items-start justify-between gap-3">
          <h2 className="text-[23px] font-semibold tracking-[-0.015em] text-nevo-near-black xl:text-[26px]">
            Invite a new admin
          </h2>
          <button
            type="button"
            onClick={close}
            disabled={phase === "sending"}
            aria-label="Close"
            className="flex size-[34px] flex-none cursor-pointer items-center justify-center rounded-lg text-nevo-near-black transition-colors hover:bg-nevo-near-black/[0.06] disabled:cursor-default disabled:opacity-40"
          >
            <CloseIcon />
          </button>
        </div>
        <p className="mt-1.5 text-[15.5px] leading-[1.55] text-nevo-near-black/68">
          {/*
            * WAS: "They'll get an email to set a password and join."
            *
            * Nothing supported that. The 201 carries `invitationId`,
            * `userId`, `email`, `role`, `scopes`, `invitationToken` and
            * `expiresAt` - and NO delivery state of any kind, unlike the
            * student invites, which have `deliveryStatus` precisely so a
            * screen can tell. So the console can no more promise an email than
            * deny one, and it does neither: it hands over the link.
            */}
          They&rsquo;ll set a password and join from a link you give them.
        </p>

        <label
          htmlFor="invite-email"
          className="mt-7 block text-[13px] font-semibold text-nevo-near-black/70"
        >
          Email address
        </label>
        <input
          id="invite-email"
          type="email"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          placeholder="g.eze@brightgate.edu.ng"
          disabled={phase !== "idle"}
          className="mt-2 h-[52px] w-full rounded-[10px] border-[1.5px] border-nevo-near-black/16 bg-nevo-cream-elevated px-4 text-[16px] text-nevo-near-black outline-none transition-colors placeholder:text-nevo-near-black/68 focus:border-nevo-navy disabled:opacity-60"
        />

        <span className="mt-7 block text-[13px] font-semibold text-nevo-near-black/70">
          What can they access?
        </span>
        <ScopeChecklist on={on} setOn={setOn} disabled={phase !== "idle"} />

        {atLimit && !error ? (
          <p className="mt-4 rounded-[10px] bg-nevo-violet/16 px-4 py-3 text-[13.5px] leading-[1.5] text-nevo-near-black/78">
            {limitLine(seatLimit)}
          </p>
        ) : null}

        {error && (
          <p className="mt-4 rounded-[10px] bg-nevo-violet/16 px-4 py-3 text-[13.5px] leading-[1.5] text-nevo-near-black/78">
            {error}
          </p>
        )}

        <div className="mt-6 flex items-center gap-3.5">
          <button
            type="button"
            onClick={send}
            className={cn(
              "flex h-[50px] items-center justify-center rounded-[10px] bg-nevo-navy px-6 text-[15px] font-semibold text-nevo-cream transition-[filter]",
              valid && phase === "idle"
                ? "cursor-pointer hover:brightness-110 active:brightness-93"
                : "cursor-default opacity-50",
            )}
          >
            {phase === "sending"
              ? "Sending…"
              : phase === "sent"
                ? "Invitation created"
                : "Send invitation"}
          </button>
          {phase === "idle" && (
            <button
              type="button"
              onClick={onCancel}
              className="h-[50px] cursor-pointer rounded-[10px] px-4 text-sm font-medium text-nevo-navy transition-colors hover:bg-nevo-navy/6"
            >
              Cancel
            </button>
          )}
        </div>

        {invited ? (
          /*
            * The handover. Held on screen until the admin says they are done -
            * this used to navigate away on a 1.4s timer, taking the only copy
            * of the token with it.
            *
            * No red, and no claim in either direction about email.
            */
          <div className="mt-6 rounded-[10px] bg-nevo-violet/[0.18] px-5 py-4 text-nevo-navy">
            <p className="m-0 text-[14.5px] leading-[1.55]">
              <strong>{invited.email}</strong> is invited. Send them this link
              &ndash; it&rsquo;s how they set a password and join.
            </p>
            <div className="mt-3 flex items-center gap-3">
              <span className="min-w-0 flex-1 truncate rounded-[8px] bg-nevo-cream px-3 py-2 font-mono text-[12.5px] text-nevo-near-black">
                {adminActivationLink(invited)}
              </span>
              <button
                type="button"
                onClick={() => {
                  navigator.clipboard
                    ?.writeText(adminActivationLink(invited))
                    .then(() => setCopied(true))
                    // A clipboard the browser refuses is not a copy.
                    .catch(() => setCopied(false));
                }}
                className="shrink-0 cursor-pointer text-[13px] font-semibold text-nevo-navy hover:underline"
              >
                {copied ? "Copied" : "Copy"}
              </button>
            </div>
            <p className="m-0 mt-2.5 text-[13px] leading-[1.5]">
              It expires {longDate(invited.expiresAt)}. There is no way to
              resend or cancel an admin invitation yet, so keep this link until
              they have used it.
            </p>
            <button
              type="button"
              onClick={onSent}
              className="mt-3.5 cursor-pointer text-[13.5px] font-semibold text-nevo-navy hover:underline"
            >
              Done
            </button>
          </div>
        ) : null}
      </div>
    </div>
  );
}
