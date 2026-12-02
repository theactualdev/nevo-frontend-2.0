"use client";

import { NevoSelect } from "@/components/shared/NevoSelect";
import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useStillHere } from "@/hooks/useStillHere";
import { classesApi, type AdminClass } from "@/lib/api/classes";
import { invitedClassIds, invitesApi, type Invitation } from "@/lib/api/invites";
import { cn } from "@/lib/utils";
import {
  CARD,
  GHOST_BTN,
  CheckIcon,
  Modal,
  PausedNote,
  PRIMARY_BTN,
  PlusIcon,
  ROW_DIVIDER,
} from "../Roster/primitives";
import { useSetupGate } from "@/hooks";
import { BulkImportModal } from "./BulkImportModal";
import { InviteStatusPill, normaliseStatus } from "./inviteStatus";
import { reissueRefusal, reissuedLine } from "./reissueCopy";
import { PAGE_SIZE, matchesStatus, pageWindow, statTiles } from "./inviteFilters";
import { NewInviteModal } from "./NewInviteModal";
import { LinkHandout } from "./LinkHandout";
import {
  confirmedSent,
  needsManualDelivery,
  unconfirmedResendLead,
  unconfirmedResendToast,
} from "./deliveryCopy";
import { bulkResendLines, resendable, type BulkResendTally } from "./bulkResend";
import { inviteeName, joinLink } from "./joinLink";
import { NoAccess, failureKind } from "../NoAccess";

/**
 * D19 School Invitations (SCRUM-79) - the single home for inviting teachers.
 *
 * D6 Teachers links here rather than carrying its own invite form; SCRUM-40
 * is explicit that it must not rebuild one.
 *
 * The tone is set by the frame and worth keeping: calm status only. Soft
 * violet for pending, navy for joined, muted near-black for expired, and
 * failures follow gentle recovery rather than alarm. Nothing here is red,
 * because none of it is an emergency - an expired invite is Tuesday.
 *
 * D19's CLASS AND INVITED COLUMNS ARE HERE (9 Oct): the row carries
 * `classId` and `createdAt` now, so each invite shows the class it was sent
 * for and the day it went, and the class filter works. An invite with no
 * class, or one sent before the field existed, shows a dash rather than a
 * guess. Since T15 an invite carries `classes` instead, and shows every
 * class on it (`invitedClassIds`).
 *
 * CHILDREN ARE NOT INVITED (design, 1 Oct; SCRUM-215 on the backend, where
 * `InvitableRole` is now `teacher` only). A child has no email and joins with
 * the school code and their Student ID, so every student invite this screen
 * sent was refused.
 *
 * AND THE STUDENTS TAB IS GONE TOO (Lydia's L2, 14 Oct): "Remove the student
 * invite path rather than leaving it unreachable. A route that cannot be used
 * is a route somebody will try to use." It had stayed to list older student
 * invitations and the consent each carried. Those are no longer listed here,
 * and a child's consent is shown on Students - not here. What is left is one
 * quiet line that sends an admin looking for a child to Students, where a
 * child is enrolled and their sign-in details are downloaded.
 */

type Phase = "loading" | "ready" | "failed" | "denied";

const TOAST_MS = 3000;

const STATUS_FILTERS = [
  { value: "", label: "Any status" },
  { value: "pending", label: "Pending" },
  { value: "joined", label: "Joined" },
  { value: "expired", label: "Expired" },
];

const SEARCH_BAR =
  "flex h-[42px] w-full max-w-[320px] flex-1 items-center gap-[9px] rounded-[10px] border-[1.5px] border-nevo-near-black/10 bg-nevo-cream-elevated px-[15px] text-[14.5px] text-nevo-near-black outline-none transition-colors placeholder:text-nevo-near-black/50 focus-within:border-nevo-navy";

const FILTER_PILL =
  "flex h-[42px] cursor-pointer items-center gap-[7px] rounded-[10px] border-[1.5px] border-nevo-near-black/16 px-[14px] text-[13.5px] font-medium text-nevo-near-black/72 transition-colors hover:bg-nevo-navy/[0.06]";

function SearchIcon() {
  return (
    <svg
      width="17"
      height="17"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      className="flex-none text-nevo-near-black/50"
    >
      <circle cx="11" cy="11" r="7" />
      <path d="M21 21l-4-4" />
    </svg>
  );
}

function formatDate(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "—";
  return d.toLocaleDateString("en-GB", { day: "numeric", month: "short" });
}

/**
 * A RESEND ANSWER IS NOT A WHOLE INVITATION (SCRUM-212). `resend_invite`
 * returns the new token, expiry and delivery, and no role, name, email or
 * status - absent or null. Swapping it in for the row dropped the role, the
 * teachers-only filter then dropped the row, and a list of one read "No
 * invites yet". Keep the row; take only the values the answer carries.
 */
export function withResend(row: Invitation, answer: Invitation): Invitation {
  const carried = Object.fromEntries(
    Object.entries(answer).filter(([, value]) => value !== undefined && value !== null),
  ) as Partial<Invitation>;
  return { ...row, ...carried };
}

export function InvitationsView() {
  const [phase, setPhase] = useState<Phase>("loading");
  const [invites, setInvites] = useState<Invitation[]>([]);
  const [classes, setClasses] = useState<AdminClass[]>([]);
  const [status, setStatus] = useState("");
  /** D19's Class filter. Empty: every class, and invites with none. */
  const [classFilter, setClassFilter] = useState("");
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const [composing, setComposing] = useState(false);
  /** D24 / D01b: inviting, resending and revoking pause while setup is unfinished. */
  const { writesPaused } = useSetupGate();
  const [importing, setImporting] = useState(false);
  const [toast, setToast] = useState("");
  /*
   * The invitation whose link the admin now has to deliver themselves.
   * Persistent and in-row, NOT a toast: a three-second message is no place
   * to hand someone a link they are responsible for sending.
   */
  const [handout, setHandout] = useState<Invitation | null>(null);
  /**
   * Rows whose resend the backend confirmed emailing, with the line D19 draws
   * under them - "Invite resent to n.obi@…". In the row and kept, where this
   * was a three-second toast at the foot of the screen: an admin working down
   * a list of pending invites needs to see which ones they have already done.
   */
  const [resent, setResent] = useState<Record<string, string>>({});
  const [confirmRevoke, setConfirmRevoke] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  /*
   * MASS RESEND (Olayinka's TO-DO item 9) - D07's bulk pattern over the row's
   * own resend; see `bulkResend.ts`. What is resent is always the ticked rows
   * still on this page and still resendable (`chosen`), so a filter changed
   * after ticking never resends to someone the admin can no longer see.
   */
  const [selected, setSelected] = useState<Set<string>>(() => new Set());
  const [confirmingBulk, setConfirmingBulk] = useState(false);
  const [bulkProgress, setBulkProgress] = useState<{ done: number; total: number } | null>(null);
  const [bulkLines, setBulkLines] = useState<string[] | null>(null);
  /** The instant every row's expiry is judged against - see `normaliseStatus`. */
  const [now, setNow] = useState(0);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const mounted = useStillHere(); // A read that answers after this has gone sets nothing (check 21).

  useEffect(
    () => () => {
      if (timer.current) clearTimeout(timer.current);
    },
    [],
  );

  const say = useCallback((message: string) => {
    setToast(message);
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => setToast(""), TOAST_MS);
  }, []);

  const load = useCallback(() => {
    Promise.all([invitesApi.list(), classesApi.list()])
      .then(([rows, cls]) => {
        if (!mounted.current) return;
        setInvites(rows);
        setClasses(cls);
        setNow(Date.now());
        setPhase("ready");
      })
      .catch((err: unknown) => {
        if (mounted.current) setPhase(failureKind(err));
      });
  }, [mounted]);

  useEffect(() => {
    load();
  }, [load]);

  /*
   * Teachers only. An older invitation sent to a student can still come back
   * from the list; it is not shown (L2, 14 Oct).
   */
  const teacherInvites = useMemo(
    () => invites.filter((i) => (i.role ?? "").toLowerCase() === "teacher"),
    [invites],
  );

  const classNames = useMemo(
    () => new Map(classes.map((c) => [c.id, c.name])),
    [classes],
  );

  const visible = useMemo(() => {
    const needle = search.trim().toLowerCase();
    return teacherInvites.filter((i) => {
      if (!matchesStatus(i, status, now)) return false;
      if (classFilter && !invitedClassIds(i).includes(classFilter)) return false;
      if (!needle) return true;
      return (
        (i.name ?? "").toLowerCase().includes(needle) ||
        (i.email ?? "").toLowerCase().includes(needle)
      );
    });
  }, [teacherInvites, search, status, classFilter, now]);

  const stats = useMemo(() => statTiles(teacherInvites, now), [teacherInvites, now]);

  /*
   * Paged. This screen's own bulk import takes five hundred rows in one go and
   * the table rendered every one of them, so a school that imported its roster
   * met a list it could only scroll.
   *
   * The window is CLAMPED rather than trusted: narrowing a filter while on
   * page four would otherwise leave an admin looking at an empty table with no
   * indication that the rows are elsewhere.
   */
  const pager = pageWindow(visible.length, page);
  const rows = visible.slice(pager.start, pager.start + PAGE_SIZE);
  /** What a tick can reach: this page's rows that Resend is offered on. */
  const selectable = rows.filter((inv) => resendable(normaliseStatus(inv.status, inv.expiresAt, now)));
  const chosen = selectable.filter((inv) => selected.has(inv.id));
  const allChosen = selectable.length > 0 && chosen.length === selectable.length;
  const bulkBusy = bulkProgress !== null;
  const toggle = (id: string) =>
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  const filtering = Boolean(search.trim() || status || classFilter);

  /** Any change to what is being looked at starts again at the top. */
  const filterBy = (next: string) => {
    setStatus(next);
    setPage(1);
  };

  /** Straight to the clipboard - the recovery this screen never offered. */
  const copyLink = (invite: Invitation) => {
    const link = joinLink(invite.token);
    if (!link) return;
    navigator.clipboard
      ?.writeText(link)
      .then(() => say(`${inviteeName(invite)}'s link is copied`))
      .catch(() => say("Your browser wouldn't let us copy that"));
  };

  /**
   * Resend a live or expired invite, or REISSUE a revoked one (ed123cb;
   * Lydia's "Reissue invitation", 31 Oct). Both send the invitation again and
   * answer with the refreshed row, so they share one path: the row is
   * replaced, and delivery is read from this answer.
   */
  const resend = (invite: Invitation, via: "resend" | "reissue" = "resend") => {
    setBusy(invite.id);
    setHandout(null);
    setResent((prev) => {
      const next = { ...prev };
      delete next[invite.id];
      return next;
    });
    (via === "reissue" ? invitesApi.reissue(invite.id) : invitesApi.resend(invite.id))
      .then((answer) => {
        const updated = withResend(invite, answer);
        setInvites((prev) => prev.map((i) => (i.id === updated.id ? withResend(i, answer) : i)));
        /*
         * `deliveryStatus` was returned by this very call and never read, so
         * the toast said "Invite resent to <name>" over a backend answer of
         * `email_not_configured` - which the spec defines as nobody having
         * been emailed. Resending again does the same nothing.
         */
        /*
         * ASSERT DELIVERY ONLY WHEN TOLD. The check used to be
         * `needsManualDelivery(...)`, so a null or absent `deliveryStatus` -
         * nullable in the contract, and cast unchecked by the client - fell
         * through to "Invite resent to <name>" over a response that
         * established nothing. Read from THIS answer, never the kept row: a
         * row's old "sent" is no news about this resend.
         */
        if (!confirmedSent(answer.deliveryStatus)) {
          setHandout(updated);
          say(
            unconfirmedResendToast(
              answer.deliveryStatus,
              Boolean(joinLink(updated.token)),
            ),
          );
          return;
        }
        setResent((prev) => ({
          ...prev,
          [updated.id]:
            via === "reissue"
              ? reissuedLine(updated.email ?? inviteeName(updated))
              : `Invite resent to ${updated.email ?? inviteeName(updated)}`,
        }));
      })
      .catch((err: unknown) => {
        if (via === "reissue") {
          // A refusal is the server's answer, and trying again won't change
          // it - in Lydia's words (see `reissueCopy`).
          say(reissueRefusal(err) ?? "That didn't reissue. We're on it - try again in a moment.");
          return;
        }
        say("That didn't resend. We're on it - try again in a moment.");
      })
      .finally(() => setBusy(null));
  };

  /** The ticked invites, one resend after another, then one outcome line. */
  const resendChosen = async () => {
    const targets = chosen;
    setConfirmingBulk(false);
    setBulkLines(null);
    setHandout(null);
    setResent((prev) => {
      const next = { ...prev };
      targets.forEach((t) => delete next[t.id]);
      return next;
    });
    setBulkProgress({ done: 0, total: targets.length });
    const tally: BulkResendTally = { resent: 0, noEmail: 0, unconfirmed: 0, failed: 0 };
    for (const [i, invite] of targets.entries()) {
      try {
        const answer = await invitesApi.resend(invite.id);
        setInvites((prev) => prev.map((row) => (row.id === invite.id ? withResend(row, answer) : row)));
        // Read from THIS answer, as the single resend does.
        if (confirmedSent(answer.deliveryStatus)) tally.resent += 1;
        else if (needsManualDelivery(answer.deliveryStatus)) tally.noEmail += 1;
        else tally.unconfirmed += 1;
      } catch {
        tally.failed += 1;
      }
      setBulkProgress({ done: i + 1, total: targets.length });
    }
    setBulkProgress(null);
    setBulkLines(bulkResendLines(tally));
    setSelected(new Set());
  };

  const revoke = (invite: Invitation) => {
    setBusy(invite.id);
    invitesApi
      .revoke(invite.id)
      .then(() => {
        setInvites((prev) => prev.filter((i) => i.id !== invite.id));
        setConfirmRevoke(null);
        say(`${invite.name ?? invite.email ?? "That invite"}'s link no longer works`);
      })
      .catch(() => say("That didn't revoke. We're on it - try again in a moment."))
      .finally(() => setBusy(null));
  };

  return (
    <div className="mx-auto w-full max-w-[1040px] px-[38px] py-[34px] xl:px-[52px] xl:py-11">
      <div className="mx-auto max-w-[900px]">
        <div className="flex items-start justify-between gap-6">
          <div>
            <h2 className="m-0 text-[28px] font-semibold tracking-[-0.018em] text-nevo-near-black">
              Invite your school
            </h2>
            <p className="mt-1.5 text-[14.5px] text-nevo-near-black/60">
              Add teachers to start using Nevo
            </p>
          </div>
          <div className="flex flex-none gap-3">
            <button
              type="button"
              onClick={() => setImporting(true)}
              disabled={writesPaused}
              className={GHOST_BTN}
            >
              Bulk import
            </button>
            <button
              type="button"
              onClick={() => setComposing(true)}
              disabled={writesPaused}
              className={PRIMARY_BTN}
            >
              <PlusIcon />
              New invite
            </button>
          </div>
        </div>

        <PausedNote className="mt-3" />

        {phase === "loading" ? <div className={cn(CARD, "mt-6 h-[320px] animate-pulse")} /> : null}

        {phase === "denied" ? (
          <NoAccess what="invitations" />
        ) : phase === "failed" ? (
          <div className={cn(CARD, "mt-6 px-[26px] py-7")}>
            <h3 className="text-[17px] font-semibold text-nevo-near-black">
              We couldn&rsquo;t load your invitations
            </h3>
            <p className="mt-2 max-w-[52ch] text-sm leading-[1.55] text-nevo-near-black/62">
              Nothing has changed, and no invite has been affected. Try again in
              a moment.
            </p>
            <button
              type="button"
              onClick={() => {
                setPhase("loading");
                load();
              }}
              className={cn(PRIMARY_BTN, "mt-5")}
            >
              Try again
            </button>
          </div>
        ) : null}

        {/* The one signpost for an admin who came here to add a child. */}
        {phase === "ready" ? (
          <p className="mt-4 max-w-[64ch] text-[14px] leading-[1.6] text-nevo-near-black/66">
            Children aren&rsquo;t sent invitations. They sign in with your school
            code and their Student ID, so there&rsquo;s no link to send. Add them
            from{" "}
            <Link
              href="/admin/students"
              className="font-semibold text-nevo-navy hover:opacity-75"
            >
              Students
            </Link>
            , where you can also download their sign-in details.
          </p>
        ) : null}

        {phase === "ready" && teacherInvites.length === 0 && !filtering ? (
          <div className={cn(CARD, "mt-6 px-6 py-16 text-center")}>
            <h3 className="m-0 text-xl font-semibold text-nevo-near-black">
              No invites yet
            </h3>
            <p className="mt-2.5 text-[15px] leading-[1.6] text-nevo-near-black/64">
              Invite your teachers to get started.
            </p>
            <button
              type="button"
              onClick={() => setComposing(true)}
              disabled={writesPaused}
              className={cn(PRIMARY_BTN, "mx-auto mt-6")}
            >
              Send first invite
            </button>
          </div>
        ) : null}

        {phase === "ready" && (teacherInvites.length > 0 || filtering) ? (
          <>
            {/* D19 draws these as the screen's primary filter control, and
                they were three numbers nobody could press. The first of them
                counted the whole list, which is not a subset anything can
                select - so the set is now the frame's own Pending / Joined /
                Expired, and pressing the active one clears back to all.

                D19'S SIZE AND ROW (24 Nov QA). The frame draws compact pills,
                not tiles: one row at every width - sharing it on the tablet
                frame (10 apart, padding 10/14, figure 15), their own width
                on desktop (12 apart, min 74, padding 12/16, figure 16). They
                were 34px figures, stacked one per row below 1280. The label
                is the frame's violet in its readable shade. */}
            <div className="mt-6 flex gap-2.5 xl:mt-[18px] xl:gap-3">
              {stats.map((s) => {
                const on = status === s.key;
                return (
                  <button
                    key={s.key}
                    type="button"
                    aria-pressed={on}
                    onClick={() => filterBy(on ? "" : s.key)}
                    className={cn(
                      "min-w-[74px] flex-1 cursor-pointer rounded-lg border-[1.5px] px-3.5 py-2.5 text-left transition-colors xl:flex-none xl:px-4 xl:py-3",
                      on
                        ? "border-nevo-violet bg-nevo-cream-elevated"
                        : "border-transparent bg-nevo-cream-inset hover:border-nevo-violet/40 hover:bg-nevo-cream-elevated",
                    )}
                  >
                    <span className="block text-[15px] leading-tight font-semibold text-nevo-near-black xl:text-[16px]">
                      {s.n}
                    </span>
                    <span
                      className={cn(
                        "mt-0.5 block text-[11.5px] xl:text-[12px]",
                        on ? "font-semibold text-nevo-navy" : "text-nevo-violet-text",
                      )}
                    >
                      {s.label}
                    </span>
                  </button>
                );
              })}
            </div>

            <div className="mt-5 flex flex-wrap items-center gap-3">
              <label className={SEARCH_BAR}>
                <SearchIcon />
                <input
                  type="search"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search teachers"
                  aria-label="Search teachers"
                  className="min-w-0 flex-1 border-none bg-transparent outline-none"
                />
              </label>
              <NevoSelect
                aria-label="Filter by status"
                value={status}
                onValueChange={filterBy}
                options={STATUS_FILTERS}
                triggerClassName={FILTER_PILL}
              />
              {classes.length > 0 ? (
                <NevoSelect
                  aria-label="Filter by class"
                  value={classFilter}
                  onValueChange={(v) => {
                    setClassFilter(v);
                    setPage(1);
                  }}
                  options={[
                    { value: "", label: "All classes" },
                    ...classes.map((c) => ({ value: c.id, label: c.name })),
                  ]}
                  triggerClassName={FILTER_PILL}
                />
              ) : null}
            </div>

            {/*
              * CARDS BELOW 1280, A TABLE ABOVE (Lydia, 7 Oct): "A table at
              * tablet width is a row of truncated columns." Desktop starts at
              * 1280 in every console (Lydia, 16 Nov, SCRUM-347). Below `xl` the
              * shared card dissolves, the column headings go, and each
              * invitation becomes its own card - name and email in full, the
              * status pill beside them, the actions along the bottom - as
              * D19's tablet card frame draws it. One list, two layouts, so
              * the two cannot drift apart.
              */}
            {/* What the mass resend came to, every invite accounted for, as
                D07's bulk send says its own. */}
            {bulkLines && bulkLines.length > 0 ? (
              <div
                role="status"
                className="mt-4 rounded-[10px] bg-nevo-violet/[0.18] px-4 py-3 text-[13.5px] leading-[1.55] text-nevo-navy"
              >
                {bulkLines.map((line) => (
                  <p key={line} className="m-0">
                    {line}
                  </p>
                ))}
              </div>
            ) : null}

            <div className={cn(CARD, "mt-4 max-xl:overflow-visible max-xl:rounded-none max-xl:bg-transparent max-xl:shadow-none")}>
              <div className="grid grid-cols-[20px_1.2fr_1.3fr_96px_72px_104px_150px] gap-4 border-b border-nevo-near-black/8 bg-nevo-near-black/[0.03] px-6 py-[13px] text-[11.5px] font-semibold uppercase tracking-[0.05em] text-nevo-near-black/50 max-xl:hidden">
                <span className="flex items-center">
                  {/* D07's select-all: this page's rows that can be resent. */}
                  <input
                    type="checkbox"
                    aria-label="Select every invite that can be resent"
                    checked={allChosen}
                    ref={(el) => {
                      if (el) el.indeterminate = chosen.length > 0 && !allChosen;
                    }}
                    disabled={selectable.length === 0 || bulkBusy || writesPaused}
                    onChange={() =>
                      setSelected(allChosen ? new Set() : new Set(selectable.map((inv) => inv.id)))
                    }
                    className="size-4 cursor-pointer accent-nevo-navy disabled:cursor-not-allowed"
                  />
                </span>
                <span>Name</span>
                <span className="max-xl:hidden">Email</span>
                <span>Class</span>
                <span>Invited</span>
                <span>Status</span>
                <span className="text-right">Actions</span>
              </div>

              {visible.length === 0 ? (
                <div className="px-6 py-12 text-center max-xl:rounded-xl max-xl:bg-nevo-cream-elevated">
                  <p className="m-0 text-[15px] font-semibold text-nevo-near-black">
                    No invites match
                  </p>
                  <p className="mt-1.5 text-sm text-nevo-near-black/62">
                    Try a different name or filter.
                  </p>
                  <button
                    type="button"
                    onClick={() => {
                      setSearch("");
                      setClassFilter("");
                      filterBy("");
                    }}
                    className="mt-3 cursor-pointer text-sm font-semibold text-nevo-navy hover:opacity-75"
                  >
                    Clear filters
                  </button>
                </div>
              ) : (
                rows.map((invite, i) => {
                  const s = normaliseStatus(invite.status, invite.expiresAt, now);
                  /**
                   * The classes it was sent for, by name - the class's name
                   * now, else the one the server resolved; null when none or
                   * unknown.
                   */
                  const className =
                    invitedClassIds(invite)
                      .map(
                        (id) =>
                          classNames.get(id) ??
                          invite.classes?.find((c) => c.classId === id)?.className ??
                          null,
                      )
                      .filter(Boolean)
                      .join(", ") || null;
                  const confirming = confirmRevoke === invite.id;
                  const working = busy === invite.id;
                  const joined = s === "joined";
                  return (
                    <div
                      key={invite.id}
                      className={cn(
                        "px-6 py-[15px] max-xl:mb-3 max-xl:rounded-xl max-xl:bg-nevo-cream-elevated max-xl:px-5 max-xl:py-4 max-xl:shadow-[0_2px_8px_rgba(0,0,0,0.06)]",
                        // The divider is the table's; cards are apart already.
                        i < rows.length - 1 && cn(ROW_DIVIDER, "max-xl:border-b-0"),
                      )}
                    >
                      <div className="grid grid-cols-[20px_1.2fr_1.3fr_96px_72px_104px_150px] items-center gap-4 max-xl:grid-cols-[20px_minmax(0,1fr)_auto] max-xl:items-start max-xl:gap-x-3 max-xl:gap-y-3">
                        <span className="flex items-center max-xl:pt-0.5">
                          {/* Only where Resend is offered: a joined, revoked
                              or account-changed invite has nothing to resend. */}
                          <input
                            type="checkbox"
                            aria-label={`Select ${invite.name ?? invite.email ?? "this invite"}`}
                            checked={resendable(s) && selected.has(invite.id)}
                            disabled={!resendable(s) || bulkBusy || writesPaused}
                            onChange={() => toggle(invite.id)}
                            className="size-4 cursor-pointer accent-nevo-navy disabled:cursor-not-allowed disabled:opacity-35"
                          />
                        </span>
                        <span className="min-w-0">
                          <span className="block truncate text-[15px] font-semibold text-nevo-near-black max-xl:whitespace-normal max-xl:break-words">
                            {invite.name ?? invite.email ?? "Invited person"}
                          </span>
                          {/* On a card the email sits under the name, whole -
                              the table gives it a column of its own. */}
                          {invite.name && invite.email ? (
                            <span className="block break-all text-[13px] text-nevo-near-black/66 xl:hidden">
                              {invite.email}
                            </span>
                          ) : null}
                          <span className="block text-[12.5px] text-nevo-near-black/55">
                            Expires {formatDate(invite.expiresAt)}
                          </span>
                          {/* On a card, D19's tablet line carries the class
                              and "Invited 9 Jul"; the table has columns. */}
                          {className || invite.createdAt ? (
                            <span className="block text-[12.5px] text-nevo-near-black/55 xl:hidden">
                              {[
                                className,
                                invite.createdAt ? `Invited ${formatDate(invite.createdAt)}` : null,
                              ]
                                .filter(Boolean)
                                .join(" · ")}
                            </span>
                          ) : null}
                        </span>
                        <span className="min-w-0 truncate text-sm text-nevo-near-black/66 max-xl:hidden">
                          {invite.email ?? "—"}
                        </span>
                        <span className="min-w-0 truncate text-sm text-nevo-near-black/66 max-xl:hidden">
                          {className ?? "—"}
                        </span>
                        <span className="text-sm text-nevo-near-black/66 tabular-nums max-xl:hidden">
                          {invite.createdAt ? formatDate(invite.createdAt) : "—"}
                        </span>
                        <span className="flex max-xl:col-start-3 max-xl:row-start-1 max-xl:justify-end">
                          <InviteStatusPill status={s} />
                        </span>
                        {/*
                          * D19'S ACTIONS COLUMN IS ICONS (Olayinka's TO-DO
                          * item 10, 24 Nov). Its table draws Resend and Revoke
                          * as 28px icon buttons, right-aligned 8px apart; this
                          * drew them as words, so once a resend handed back a
                          * link and "Copy link" joined them, three words
                          * wrapped in a 150px column. At the table's widths
                          * they are D19's icons now, each keeping its word as
                          * its name; "Copy link" - ours, D19 has no glyph for
                          * it - stays a word and fits beside them. The cards
                          * below 1280 keep the words, as D19's cards do.
                          */}
                        <span className="flex items-center gap-3 xl:justify-end xl:gap-2 max-xl:col-span-3 max-xl:border-t max-xl:border-nevo-near-black/[0.07] max-xl:pt-3">
                          {/*
                            * EACH ACTION ONLY WHERE IT MEANS SOMETHING, as the
                            * frame draws them. All three used to show on every
                            * row that had not joined - so an expired invite
                            * offered Revoke, and a revoked one offered a dead
                            * link to copy and hand to someone.
                            */}
                          {joined ? (
                            <span className="text-[13px] text-nevo-near-black/45">
                              Nothing to do
                            </span>
                          ) : s === "revoked" ? (
                            /* A revoked teacher can only come back through
                               their original invitation (ed123cb): a new one
                               is refused. Lydia's words, 31 Oct (Q11a). */
                            <button
                              type="button"
                              disabled={working || writesPaused}
                              onClick={() => resend(invite, "reissue")}
                              className="cursor-pointer text-[13.5px] font-semibold text-nevo-navy transition-opacity hover:opacity-75 disabled:opacity-45"
                            >
                              Reissue invitation
                            </button>
                          ) : (
                            <>
                              {/* Only when the read actually carried a
                                  token - `token` is nullable in the contract
                                  and only promised on create - and only while
                                  the invite is live: an expired link is dead. */}
                              {s === "pending" && joinLink(invite.token) ? (
                                <button
                                  type="button"
                                  onClick={() => copyLink(invite)}
                                  className="cursor-pointer text-[13.5px] font-semibold text-nevo-navy transition-opacity hover:opacity-75"
                                >
                                  Copy link
                                </button>
                              ) : null}
                              {/* Not for "Account changed": the server refuses
                                  it, and "resending something that will be
                                  refused wastes the sender's time twice"
                                  (Lydia, 31 Oct, Q11c). */}
                              {s === "conflicted" ? null : (
                                <button
                                  type="button"
                                  title="Resend invite"
                                  disabled={working || writesPaused}
                                  onClick={() => resend(invite)}
                                  className={cn(
                                    "cursor-pointer text-[13.5px] font-semibold text-nevo-navy transition-opacity hover:opacity-75 disabled:opacity-45",
                                    ICON_ACTION,
                                    "xl:hover:bg-nevo-navy/10",
                                  )}
                                >
                                  <SendGlyph />
                                  <span className="xl:sr-only">Resend</span>
                                </button>
                              )}
                              {/* Revoke is for a live invite - one whose
                                  account changed is still live on the server.
                                  An expired one already cannot be used. */}
                              {s === "pending" || s === "conflicted" ? (
                                <button
                                  type="button"
                                  title="Revoke invite"
                                  disabled={working || writesPaused}
                                  onClick={() => setConfirmRevoke(confirming ? null : invite.id)}
                                  className={cn(
                                    "cursor-pointer text-[13.5px] font-semibold text-nevo-near-black/60 transition-opacity hover:opacity-75 disabled:opacity-45",
                                    ICON_ACTION,
                                    "xl:text-nevo-near-black/40 xl:hover:bg-nevo-near-black/[0.06] xl:hover:text-nevo-near-black/80",
                                  )}
                                >
                                  <RevokeGlyph />
                                  <span className="xl:sr-only">Revoke</span>
                                </button>
                              ) : null}
                            </>
                          )}
                        </span>
                      </div>

                      {resent[invite.id] ? (
                        <p
                          role="status"
                          className="m-0 mt-3 flex items-center gap-[7px] rounded-lg bg-[#e5dfd3] px-3.5 py-2.5 text-[13px] text-nevo-navy motion-safe:animate-nevo-rise"
                        >
                          <CheckIcon size={13} />
                          {resent[invite.id]}
                        </p>
                      ) : null}

                      {handout?.id === invite.id ? (
                        <LinkHandout
                          className="mt-3"
                          invites={[handout]}
                          lead={unconfirmedResendLead(
                            handout.deliveryStatus,
                            Boolean(joinLink(handout.token)),
                            inviteeName(handout),
                          )}
                          /* NOT "resend from the invitations list" - this IS
                             the invitations list, and that is the button they
                             just pressed. */
                          noLinkHint="Revoke and invite them again to get a fresh link."
                        />
                      ) : null}

                      {/* Inline confirm, in the row, saying exactly what happens. */}
                      {confirming ? (
                        <div className="mt-3 rounded-[10px] bg-nevo-violet/[0.18] px-4 py-3">
                          <p className="m-0 text-[13.5px] font-semibold text-nevo-navy">
                            Revoke this invite?
                          </p>
                          <p className="m-0 mt-1 text-[13.5px] leading-[1.5] text-nevo-navy/85">
                            {invite.name ?? invite.email ?? "This person"}&rsquo;s
                            link will stop working immediately, and any classes
                            assigned to them come off too.
                          </p>
                          <div className="mt-3 flex gap-2.5">
                            <button
                              type="button"
                              disabled={working || writesPaused}
                              onClick={() => revoke(invite)}
                              className="cursor-pointer rounded-lg bg-nevo-navy px-4 py-2 text-[13.5px] font-semibold text-nevo-cream transition-[filter] hover:brightness-110 disabled:opacity-60"
                            >
                              Revoke
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmRevoke(null)}
                              className="cursor-pointer rounded-lg px-4 py-2 text-[13.5px] font-semibold text-nevo-near-black/70 transition-colors hover:bg-nevo-near-black/[0.06]"
                            >
                              Keep
                            </button>
                          </div>
                        </div>
                      ) : null}
                    </div>
                  );
                })
              )}
            </div>

            {pager.label ? (
              <div className="mt-4 flex items-center justify-between gap-4">
                <span className="text-[13px] text-nevo-near-black/58">
                  {pager.label}
                </span>
                {pager.pageCount > 1 ? (
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setPage((p) => Math.max(1, p - 1))}
                      disabled={pager.page === 1}
                      aria-label="Previous page"
                      className="flex size-8 cursor-pointer items-center justify-center rounded-md border border-nevo-cream-inset bg-nevo-cream-elevated text-nevo-navy transition-colors hover:bg-nevo-navy/[0.06] disabled:cursor-default disabled:opacity-40"
                    >
                      &lsaquo;
                    </button>
                    <span className="text-[13px] font-medium text-nevo-near-black/70">
                      {`Page ${pager.page} of ${pager.pageCount}`}
                    </span>
                    <button
                      type="button"
                      onClick={() =>
                        setPage((p) => Math.min(pager.pageCount, p + 1))
                      }
                      disabled={pager.page === pager.pageCount}
                      aria-label="Next page"
                      className="flex size-8 cursor-pointer items-center justify-center rounded-md border border-nevo-cream-inset bg-nevo-cream-elevated text-nevo-navy transition-colors hover:bg-nevo-navy/[0.06] disabled:cursor-default disabled:opacity-40"
                    >
                      &rsaquo;
                    </button>
                  </div>
                ) : null}
              </div>
            ) : null}

            {/* D07's selection bar: what is ticked, a way to clear it, and
                the resend - then the progress, so a long run visibly moves. */}
            {chosen.length > 0 || bulkProgress ? (
              <div className="sticky bottom-4 z-20 mt-3 flex flex-wrap items-center justify-between gap-3 rounded-xl bg-nevo-navy px-5 py-3 text-nevo-cream shadow-[0_8px_28px_rgba(0,0,0,0.24)]">
                {bulkProgress ? (
                  <span role="status" className="text-[14px] font-semibold">
                    {`Resending ${bulkProgress.done} of ${bulkProgress.total}…`}
                  </span>
                ) : (
                  <>
                    <span className="text-[14px] font-semibold">{`${chosen.length} selected`}</span>
                    <span className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => setSelected(new Set())}
                        className="cursor-pointer rounded-lg px-3.5 py-2 text-[13.5px] font-semibold text-nevo-cream/85 transition-colors hover:bg-nevo-cream/10"
                      >
                        Clear
                      </button>
                      <button
                        type="button"
                        disabled={writesPaused}
                        onClick={() => setConfirmingBulk(true)}
                        className="cursor-pointer rounded-lg bg-nevo-cream px-4 py-2 text-[13.5px] font-semibold text-nevo-navy transition-[filter] hover:brightness-95 disabled:cursor-default disabled:opacity-60"
                      >
                        Resend invites
                      </button>
                    </span>
                  </>
                )}
              </div>
            ) : null}

            {confirmingBulk ? (
              <Modal
                title={`Resend ${chosen.length} ${chosen.length === 1 ? "invite" : "invites"}?`}
                onClose={() => setConfirmingBulk(false)}
                footer={
                  <>
                    <button type="button" onClick={() => setConfirmingBulk(false)} className={GHOST_BTN}>
                      Cancel
                    </button>
                    <button type="button" onClick={() => void resendChosen()} className={PRIMARY_BTN}>
                      Resend
                    </button>
                  </>
                }
              >
                {/* Who it goes to - the names, rather than a sentence of ours. */}
                <ul className="m-0 list-none p-0 text-[14px] leading-[1.6] text-nevo-near-black/72">
                  {chosen.map((inv) => (
                    <li key={inv.id}>{inv.name ?? inv.email ?? "Invited person"}</li>
                  ))}
                </ul>
              </Modal>
            ) : null}
          </>
        ) : null}
      </div>

      {toast ? (
        <div
          role="status"
          className="fixed bottom-8 left-1/2 z-[60] -translate-x-1/2 rounded-[10px] bg-nevo-navy px-5 py-3 text-sm font-semibold text-nevo-cream shadow-[0_8px_28px_rgba(0,0,0,0.24)] motion-safe:animate-nevo-rise"
        >
          {toast}
        </div>
      ) : null}

      {composing ? (
        <NewInviteModal
          classes={classes}
          onClose={() => setComposing(false)}
          onSent={() => load()}
        />
      ) : null}

      {importing ? (
        <BulkImportModal
          classes={classes}
          onClose={() => setImporting(false)}
          onSent={() => load()}
          onAddByHand={() => {
            setImporting(false);
            setComposing(true);
          }}
        />
      ) : null}
    </div>
  );
}

/**
 * D19's 28px icon button, at the table's widths only (`xl`). Below them it is
 * a word again, as D19's cards draw it. The glyph shows only where the word
 * is hidden, so a screen reader always meets the word.
 */
const ICON_ACTION =
  "xl:flex xl:size-7 xl:items-center xl:justify-center xl:rounded-[7px] xl:opacity-100 xl:hover:opacity-100";

/** D19's send glyph (its `sendIc`). */
function SendGlyph() {
  return (
    <svg aria-hidden width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" className="hidden xl:block">
      <path d="M22 2L11 13M22 2l-7 20-4-9-9-4z" />
    </svg>
  );
}

/** D19's revoke glyph (its `xCircleIc`). */
function RevokeGlyph() {
  return (
    <svg aria-hidden width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" className="hidden xl:block">
      <circle cx="12" cy="12" r="9" />
      <path d="M15 9l-6 6M9 9l6 6" />
    </svg>
  );
}
