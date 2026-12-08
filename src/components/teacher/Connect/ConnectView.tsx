"use client";

import { useEffect, useRef, useState } from "react";
import { useSearchParams } from "next/navigation";
import Link from "next/link";
import { BiggerScreen, usePhoneOwnBar } from "@/components/teacher/Shell/PhoneShell";
import { IllustrationWrapper } from "@/components/shared/IllustrationWrapper";
import { useConnectThreads } from "@/hooks/useConnectThreads";
import {
  type ComposeStudent,
  type Message,
} from "@/lib/mocks/teacherConnect";
import { cn } from "@/lib/utils";
import { useSystemMessages } from "@/components/shared/SystemMessages";
import { useUnsavedGuard } from "@/hooks/useUnsavedGuard";
import { useKeptDraft } from "@/hooks/useKeptDraft";
import { KeptDraftNotice } from "@/components/shared/KeptDraftNotice";
import { ComposeModal } from "./ComposeModal";
import { MaybeSample } from "@/components/shared/SampleRegion";
import { ReadFailed } from "@/components/teacher/shared/ReadFailed";
import { StudentAvatar } from "@/components/shared/StudentAvatar";
import { useStudentDirectory } from "@/hooks/useStudentDirectory";
import type { AvatarLook } from "@/lib/profile/avatarLook";

/**
 * C10 Connect - individual threads between a teacher and their students, and
 * the compose flow for starting a new one. No class-wide broadcast in v1.
 *
 * Two states: a thread, and the empty state. Parents moved to their own
 * portal in the 25 Aug drop, so the include toggle, the violet parent bubble
 * and the no-parent-contact note are all gone from here.
 *
 * EMPTY STATE: C10 draws its own ("No conversations yet") but C14 A4 draws a
 * different one for the same state - illustration, warmer heading and a New
 * message CTA. C14 governs, as it has on the previous two slices; flagged.
 *
 * Sending follows C14 B4: the bubble lands in the thread with a pop, the
 * shared bar confirms, and the thread stays open. Frame 43 settled that C14's
 * NevoToast and the system message are one thing - "one shared bar, built once
 * and used everywhere" - and this screen had its own, which also cleared a
 * failure after three seconds and drew it with a tick. A failure now stays
 * until dismissed (SM-03), and the words it was about are put back in the box.
 *
 * Live from `/api/messages/*` - see `useConnectThreads`. The thread list has
 * no message bodies, so opening a thread fetches it; sending posts and shows
 * the message the backend stored rather than an optimistic copy. Recipients
 * in compose are the teacher's real students, gathered from their class
 * rosters, because a compose list of invented children on a screen that sends
 * messages is the worst possible place for one.
 */

const PlusIcon = ({ size = 18 }: { size?: number }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden className="xl:size-[18px]">
    <path d="M12 5v14" />
    <path d="M5 12h14" />
  </svg>
);

function Bubble({ m, isNew }: { m: Message; isNew?: boolean }) {
  if (m.from === "teacher") {
    return (
      <div className="flex justify-end">
        <div
          className={cn(
            "max-w-[72%] max-md:max-w-[80%] xl:max-w-[62%] rounded-[12px_12px_4px_12px] bg-nevo-navy px-3.5 py-[11px] xl:px-4 xl:py-3",
            isNew && "motion-safe:animate-nevo-pop",
          )}
        >
          <p className="text-sm leading-[1.5] text-nevo-cream xl:text-[14.5px]">
            <span className="xl:hidden">{m.textTablet ?? m.text}</span>
            <span className="hidden xl:inline">{m.text}</span>
          </p>
          {m.time && (
            <div className="mt-1 flex items-center justify-end gap-1 xl:mt-[5px] xl:gap-[5px]">
              <span className="text-[10.5px] text-nevo-cream/63 xl:text-[11px]">{m.time}</span>
              <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden className="text-nevo-cream/60 xl:size-[13px]">
                <path d="M5 12.5l4.2 4.2L19 7" />
              </svg>
            </div>
          )}
        </div>
      </div>
    );
  }

  return (
    <div className="flex justify-start">
      <div className="max-w-[72%] max-md:max-w-[80%] xl:max-w-[62%] rounded-[12px_12px_12px_4px] bg-nevo-cream-elevated px-3.5 py-[11px] xl:px-4 xl:py-3">
        {m.label && (
          <span className="hidden items-center gap-[5px] text-[11.5px] font-semibold text-nevo-near-black/68 xl:inline-flex">
            {m.label}
          </span>
        )}
        <p className="text-sm leading-[1.5] text-nevo-near-black xl:mt-1 xl:text-[14.5px]">
          <span className="xl:hidden">{m.textTablet ?? m.text}</span>
          <span className="hidden xl:inline">{m.text}</span>
        </p>
      </div>
    </div>
  );
}

export function ConnectView() {
  const {
    threads,
    live,
    sample,
    loading,
    openThread,
    send: sendLive,
    markThreadRead,
  } = useConnectThreads();
  /*
   * THE CHILD'S AVATAR, NEVER INITIALS (SCRUM-317). A thread read from the
   * server names its child only by `recipientId`, so the look is the one on
   * that child's class roster, from the teacher's own classes. A child not
   * found there gets no tile at all - never a look they did not choose.
   */
  const { students: directory } = useStudentDirectory();
  const lookOf = (t: (typeof threads)[number]): AvatarLook | null =>
    t.look ??
    (t.recipientType === "student" && t.recipientId
      ? (directory.find((s) => s.studentId === t.recipientId)?.look ?? null)
      : null);
  const params = useSearchParams();
  /*
   * C19 B4 (design, 12 Oct): a reply notification opens ONE thread on a
   * phone, named in the link (`?thread=`). Seeded like `?student=` below -
   * in the initialiser, because the link is always a fresh mount.
   */
  const linkedThread = params.get("thread") ?? null;
  const [activeId, setActiveId] = useState<string | null>(linkedThread);
  const [draft, setDraft] = useState("");
  useUnsavedGuard(draft.trim().length > 0);
  /*
   * "Send them a message" lands here naming a child.
   *
   * THE LIVE HALF OF THIS WAS MISSING ENTIRELY until 18 Sep. The three
   * live callers - the flag card on Home, the student profile and the
   * session panel - all linked to a bare `/teacher/connect`, so compose
   * did not open at all and the action was a nav to the thread list. Only
   * the fixture profile passed the query, which is why the defect read as
   * a resolver problem rather than a missing link.
   *
   * The param is a student id live and a fixture slug signed out, and it
   * is resolved inside the modal, where the roster already is.
   *
   * Seeded in the initialiser rather than an effect: the link is always a
   * fresh mount from another route, and this keeps the modal open on first
   * paint instead of flashing the thread list first. An unknown value still
   * opens compose - the teacher can search - rather than swallowing the
   * click and looking broken.
   */
  const linked = params.get("student") ?? undefined;
  const [composeOpen, setComposeOpen] = useState(Boolean(linked));
  const [preset, setPreset] = useState<string | undefined>(linked);
  const say = useSystemMessages();
  const [newestId, setNewestId] = useState<string | null>(null);
  const endRef = useRef<HTMLDivElement>(null);
  /** Monotonic id source - Date.now() is impure and the lint rule rejects it. */
  const seq = useRef(0);
  const nextId = () => `sent-${(seq.current += 1)}`;

  // The list arrives asynchronously, so "the first thread" is derived rather
  // than assigned - setting it from an effect would be a setState during
  // render's shadow, which this codebase rules out.
  const active = threads.find((t) => t.id === activeId) ?? threads[0] ?? null;
  /*
   * A REPLY BEING WRITTEN SURVIVES THE SESSION LAPSING (SCRUM-246), kept for
   * this thread and offered back when the teacher signs in again. Only a
   * real thread has anyone to send it to, so only a real thread keeps one.
   */
  const keptReply = useKeptDraft(
    active?.recipientId ? `connect-reply:${active.id}` : null,
    draft,
    draft.trim().length > 0,
  );
  /*
   * WHAT A PHONE SEES. Only the thread the link named - never "the first
   * thread", which on a phone would be a conversation nobody asked to open.
   * Without one, Connect is a bigger-screen page: C19 draws the thread and the
   * reply, not the list.
   */
  const phoneThread = Boolean(linkedThread) && active?.id === linkedThread;
  // Still reading the list: wait, rather than flash the bigger-screen state
  // over the thread the notification is about to show.
  const phoneWaiting = Boolean(linkedThread) && loading;
  const phoneShows = phoneThread || phoneWaiting;
  // The shell's bar stands aside only once B4's own bar is on screen.
  usePhoneOwnBar(phoneThread);

  // The list endpoint carries no message bodies, so opening one fetches it.
  //
  // AND THE ONE ON SCREEN IS BEING READ (T167). With nothing chosen yet the
  // first thread opens by itself - and was never marked read, so its badge
  // and the bell's dot stayed lit over a conversation the teacher was looking
  // at. Showing it is reading it, the same as choosing it.
  useEffect(() => {
    if (!active) return;
    openThread(active.id);
    if (active.unread) markThreadRead(active.id);
  }, [active, openThread, markThreadRead]);

  const selectThread = (id: string) => {
    setActiveId(id);
    openThread(id);
    // Opening it is reading it. The endpoint exists precisely so this is a
    // deliberate write rather than a side effect of the GET above - a
    // prefetch must not be able to clear a teacher's badge.
    markThreadRead(id);
  };

  /**
   * C14 B4: the bubble lands, the bar confirms, the thread stays open.
   *
   * The bubble shown is the message the backend stored, not an optimistic
   * copy - a send that fails says so rather than leaving a message on screen
   * that does not exist.
   */
  const deliver = async (
    to: { recipientId: string; recipientType: "student" | "class" },
    text: string,
    toast = true,
    about?: { name: string; className?: string; look?: AvatarLook },
  ) => {
    const threadId = await sendLive(to, text, about);
    if (!threadId) {
      if (toast) say.show({ kind: "failed", message: "That didn’t send. Try again" });
      // THROW, do not return. Callers cannot tell success from failure if this
      // resolves either way - which is exactly how the compose modal came to
      // report "Message sent" over a send that never happened.
      throw new Error("send failed");
    }
    setActiveId(threadId);
    setNewestId(nextId());
    if (toast) say.show({ kind: "confirm", message: "Message sent" });
    requestAnimationFrame(() =>
      endRef.current?.scrollIntoView({ block: "end" }),
    );
  };

  const send = () => {
    const text = draft.trim();
    if (!text || !active?.recipientId) return;
    setDraft("");
    // The inline composer reports failure through the bar `deliver` raises,
    // so the rejection is handled here rather than surfacing twice - and the
    // words go back in the box. The box was emptied before the send, so a
    // failure that says "Try again" used to leave nothing to try again with.
    // A teacher who has started typing something else keeps that instead.
    void deliver(
      {
        recipientId: active.recipientId,
        recipientType: active.recipientType === "class" ? "class" : "student",
      },
      text,
    ).catch(() => setDraft((current) => current || text));
  };

  /**
   * RETURNS the promise, and rejects when it cannot send. The modal decides
   * what to show from it, so anything that resolves here is a claim that the
   * message reached the child.
   *
   * It used to `void` the call and return early with no studentId, so both
   * paths resolved and the modal said "Message sent" - for a failed request,
   * and for a request it had never made.
   */
  const sendFromCompose = async (student: ComposeStudent, text: string) => {
    setPreset(undefined);
    if (!student.studentId) {
      // A picker row with no id is a fixture. There is nobody to send to.
      throw new Error("no student id");
    }
    await deliver(
      { recipientId: student.studentId, recipientType: "student" },
      text,
      false,
      { name: student.name, className: student.className, look: student.look },
    );
  };

  const newMessageButton = (compact?: boolean) => (
    <button
      type="button"
      onClick={() => setComposeOpen(true)}
      className={cn(
        "inline-flex shrink-0 cursor-pointer items-center gap-2 rounded-[10px] bg-nevo-navy font-semibold text-nevo-cream transition-[filter] hover:brightness-93",
        compact
          ? "h-10 px-4 text-[13.5px] xl:h-11 xl:px-5 xl:text-[14.5px]"
          : "h-12 gap-[9px] px-[22px] text-[14.5px] xl:h-[50px] xl:px-6 xl:text-[15px]",
      )}
    >
      <PlusIcon size={compact ? 16 : 17} />
      {compact ? (
        <>
          <span className="xl:hidden">New</span>
          <span className="hidden xl:inline">New message</span>
        </>
      ) : (
        "New message"
      )}
    </button>
  );

  return (
    <div className="relative flex min-h-full flex-1 flex-col">
      {/* On a phone with no thread named: the shared state (C19 D1). */}
      {!phoneShows && <BiggerScreen />}
      <div className={cn("contents", !phoneShows && "max-md:hidden")}>
      {/* Page head - the tablet's and the desktop's. */}
      <div className="flex shrink-0 items-center justify-between px-7 pt-[22px] pb-4 max-md:hidden xl:px-8 xl:pt-7 xl:pb-5">
        <div className="min-w-0">
          <h1 className="text-[21px] font-semibold tracking-[-0.015em] text-nevo-near-black xl:text-2xl">
            Connect
          </h1>
        </div>
        {newMessageButton(true)}
      </div>

      {loading ? (
        <div className="flex min-h-0 flex-1 border-t border-nevo-near-black/8 max-md:border-t-0">
          <div className="w-[264px] shrink-0 space-y-2 border-r border-nevo-near-black/8 p-2.5 max-md:hidden xl:w-[330px] xl:p-3">
            {[0, 1, 2, 3].map((i) => (
              <div
                key={i}
                className="h-[58px] animate-pulse rounded-[10px] bg-nevo-cream-elevated"
              />
            ))}
          </div>
          <div className="flex-1">
            {/* A phone waiting on the thread it was sent to: bubbles without
                words, as the thread's own loading state draws them. */}
            <div aria-busy="true" className="flex h-full flex-col justify-end gap-3 px-[18px] py-4 md:hidden">
              <div className="h-12 w-[55%] animate-pulse rounded-[14px] bg-nevo-cream-elevated" />
              <div className="h-12 w-[45%] animate-pulse self-end rounded-[14px] bg-nevo-navy/10" />
            </div>
          </div>
        </div>
      ) : sample ? (
        /*
         * THE READ FAILED. Signed in, this listed sample conversations under
         * a line saying so - "invented data presented as real" (Lydia,
         * SCRUM-200, 28 Oct). Not the empty state either: that says there
         * are none.
         */
        <div className="flex flex-1 items-start justify-center border-t border-nevo-near-black/8 p-10 max-md:border-t-0 max-md:px-[18px] max-md:py-6 xl:p-12">
          <ReadFailed
            as="h2"
            title="We couldn’t load your messages just now"
            body="They haven’t gone anywhere. Try again in a moment."
            className="w-full"
          />
        </div>
      ) : threads.length === 0 ? (
        /* C14 A4 - the governing empty state. */
        <div className="flex flex-1 items-center justify-center border-t border-nevo-near-black/8 p-10 xl:p-12">
          <div className="flex max-w-[380px] flex-col items-center text-center xl:max-w-[420px]">
            <IllustrationWrapper
              src="/illustrations/empty-teacher-connect.png"
              alt="Two figures sitting side by side"
              width={512}
              height={512}
              className="w-[250px] xl:w-[300px]"
            />
            <h3 className="mt-5 text-xl font-semibold tracking-[-0.01em] text-nevo-near-black xl:mt-[22px] xl:text-[21px]">
              Connect with your students
            </h3>
            <p className="mt-2.5 text-[15px] leading-[1.55] text-nevo-near-black/68 xl:mt-[11px] xl:text-[15.5px]">
              <span className="xl:hidden">
                Send a note, or reply when they reach out. Threads will live
                here.
              </span>
              <span className="hidden xl:inline">
                Send a student an encouraging note, or reply when they reach
                out. Threads you start will live here.
              </span>
            </p>
            <div className="mt-[22px] xl:mt-6">{newMessageButton()}</div>
          </div>
        </div>
      ) : (
        /* Invented children and their messages, when the read failed - said
           in prose above, and now marked, so the signed-in end-to-end check
           can see it too. */
        <MaybeSample showing={!live} kind="teacher:connect">
        <div className="flex min-h-0 flex-1 border-t border-nevo-near-black/8 max-md:border-t-0">
          {/* Thread list - not on a phone (B4 is the thread alone). */}
          <div className="w-[264px] shrink-0 overflow-y-auto border-r border-nevo-near-black/8 p-2.5 max-md:hidden xl:w-[330px] xl:p-3">
            {threads.map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => selectThread(t.id)}
                // The thread SHOWN, chosen or not (T167): the first one
                // opens by itself and was never marked as the open one.
                aria-current={t.id === active?.id}
                className={cn(
                  "mb-0.5 flex w-full cursor-pointer items-center gap-2.5 rounded-[10px] px-3 py-2.5 text-left transition-colors xl:gap-3 xl:px-3.5 xl:py-3",
                  t.id === active?.id
                    ? "bg-nevo-navy/9"
                    : "hover:bg-nevo-navy/5",
                )}
              >
                {(() => {
                  const look = lookOf(t);
                  return look ? (
                    <StudentAvatar look={look} className="size-9 xl:size-10" glyphClassName="size-[58%]" />
                  ) : (
                    // Not found on the teacher's rosters: an empty slot keeps
                    // the names in line, and draws no look nobody chose.
                    <span aria-hidden className="size-9 shrink-0 xl:size-10" />
                  );
                })()}
                <span className="min-w-0 flex-1">
                  <span className="flex items-baseline justify-between gap-2">
                    <span
                      className={cn(
                        "text-sm text-nevo-near-black xl:text-[14.5px]",
                        t.unread ? "font-semibold" : "font-medium",
                      )}
                    >
                      {t.studentName}
                    </span>
                    <span className="hidden shrink-0 text-[11.5px] text-nevo-near-black/70 xl:inline">
                      {t.time}
                    </span>
                  </span>
                  {t.className && (
                    <span className="mt-px block text-[11.5px] text-nevo-near-black/70">
                      {t.className}
                    </span>
                  )}
                  <span className="mt-0.5 flex items-center gap-2 xl:mt-[3px]">
                    <span
                      className={cn(
                        "min-w-0 flex-1 truncate text-[12.5px] leading-[1.4] xl:text-[13px]",
                        t.unread
                          ? "font-medium text-nevo-near-black/80"
                          : "text-nevo-near-black/70",
                      )}
                    >
                      {t.preview}
                    </span>
                    {/* Cream on navy (Lydia, L160, 8 Dec): cream on Soft
                        Violet measured 2.34:1. */}
                    {t.unreadCount > 0 && (
                      <span className="inline-flex h-[18px] min-w-[18px] shrink-0 items-center justify-center rounded-full bg-nevo-navy px-1.5 text-[11px] font-semibold text-nevo-cream">
                        {t.unreadCount}
                      </span>
                    )}
                  </span>
                </span>
              </button>
            ))}
          </div>

          {/* Thread */}
          {active && (
            <div className="flex min-w-0 flex-1 flex-col">
              <div className="flex shrink-0 items-center justify-between gap-4 border-b border-nevo-near-black/8 px-[22px] py-3.5 max-md:border-b-0 max-md:px-4 max-md:pt-3 max-md:pb-3 xl:px-7 xl:py-[18px]">
                <div className="flex min-w-0 items-center gap-2.5 max-md:gap-3 xl:gap-3">
                  {/* B4's back, in place of the menu. Home: on a phone the
                      list behind this thread is a bigger-screen page. */}
                  <Link
                    href="/teacher/dashboard"
                    aria-label="Back to Home"
                    className="flex size-[34px] shrink-0 items-center justify-center rounded-[10px] text-nevo-navy md:hidden"
                  >
                    <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
                      <path d="M15 6l-6 6 6 6" />
                    </svg>
                  </Link>
                  {/* The child's avatar in the thread's head (C10b, C19's
                      app bar at 30px); nothing where their look is unknown. */}
                  {(() => {
                    const look = lookOf(active);
                    return look ? (
                      <StudentAvatar
                        look={look}
                        className="size-[34px] max-md:size-[30px] xl:size-[38px]"
                        glyphClassName="size-[58%]"
                      />
                    ) : null;
                  })()}
                  <div className="min-w-0">
                    <span className="truncate text-[15px] font-semibold text-nevo-near-black max-md:text-[17px] max-md:tracking-[-0.01em] xl:text-base">
                      {active.studentName}
                    </span>
                    <div className="mt-px hidden text-[12.5px] text-nevo-near-black/68 xl:block">
                      {active.className}
                    </div>
                  </div>
                </div>
              </div>

              <div className="flex min-h-0 flex-1 flex-col justify-end gap-3 overflow-y-auto px-[22px] py-5 max-md:px-[18px] max-md:py-4 xl:gap-3.5 xl:px-7 xl:py-6">
                {/* A thread the list knows about but whose bodies have not
                    arrived yet has no `messages` at all - which is exactly the
                    state a freshly-composed thread is in the instant it is
                    opened. Rendering it as an empty conversation is right;
                    crashing the whole Connect screen was not. */}
                {active.loadFailed && !active.loaded ? (
                  <div className="self-center text-center">
                    <p className="text-[14px] leading-[1.55] text-nevo-near-black/68">
                      We couldn&rsquo;t load this conversation just now. Try
                      again in a moment.
                    </p>
                    <button
                      type="button"
                      onClick={() => openThread(active.id)}
                      className="mt-3 h-10 cursor-pointer rounded-[10px] border-[1.5px] border-nevo-navy/35 px-4 text-sm font-medium text-nevo-navy transition-colors hover:bg-nevo-navy/6"
                    >
                      Try again
                    </button>
                  </div>
                ) : !active.loaded ? (
                  /* Asked for and not back: bubbles without words, not an
                     empty conversation. */
                  <div aria-busy="true" aria-label="Loading this conversation" className="flex flex-col gap-3.5">
                    <div className="h-12 w-[55%] animate-pulse rounded-[14px] bg-nevo-cream-elevated" />
                    <div className="h-12 w-[45%] animate-pulse self-end rounded-[14px] bg-nevo-navy/10" />
                  </div>
                ) : (
                  (active.messages ?? []).map((m) => (
                    <Bubble key={m.id} m={m} isNew={m.id === newestId} />
                  ))
                )}
                <div ref={endRef} />
              </div>

              {/* A fixture thread has nobody to send to. Rather than a send
                  button that quietly does nothing, the composer says so.

                  Both bars leave 84px below them, as C10 does since 13 Oct
                  (design 0ea55e4): the Ask Nevo button floats over the
                  bottom right of the page and sat on top of Send. A phone has
                  no floating button, so it keeps its own padding. */}
              {!active.recipientId ? (
                <div className="shrink-0 border-t border-nevo-near-black/8 px-[22px] pt-3.5 pb-[84px] max-md:py-3.5 xl:px-7 xl:pt-4">
                  <p className="text-[13.5px] leading-[1.5] text-nevo-near-black/68">
                    This is a sample conversation. Replying will work once we
                    can reach your messages again.
                  </p>
                </div>
              ) : (
              <div className="shrink-0 border-t border-nevo-near-black/8 px-[22px] pt-3.5 pb-[84px] max-md:px-4 max-md:py-3 xl:px-7 xl:pt-4">
              {keptReply.kept && (
                <KeptDraftNotice
                  className="mb-3"
                  onRestore={() => setDraft(keptReply.restore() ?? "")}
                  onDiscard={keptReply.discard}
                />
              )}
              <div className="flex items-center gap-2.5 xl:gap-3">
                <input
                  value={draft}
                  onChange={(e) => setDraft(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" && !e.shiftKey) {
                      e.preventDefault();
                      send();
                    }
                  }}
                  placeholder="Write a message…"
                  aria-label={`Message ${active.studentName}`}
                  className="h-11 flex-1 rounded-[10px] border-[1.5px] border-nevo-near-black/14 bg-nevo-cream-elevated px-3.5 text-sm text-nevo-near-black outline-none transition-colors focus:border-nevo-navy max-md:rounded-full max-md:px-4 xl:h-12 xl:px-4 xl:text-[14.5px]"
                />
                <button
                  type="button"
                  onClick={send}
                  disabled={!draft.trim()}
                  aria-label="Send"
                  className={cn(
                    "flex size-11 shrink-0 items-center justify-center rounded-[10px] max-md:rounded-full xl:size-12",
                    draft.trim()
                      ? "cursor-pointer bg-nevo-navy text-nevo-cream transition-[filter] hover:brightness-93"
                      : "cursor-not-allowed bg-nevo-navy/18 text-nevo-near-black/74",
                  )}
                >
                  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden className="xl:size-5">
                    <path d="M22 2L11 13" />
                    <path d="M22 2l-7 20-4-9-9-4z" />
                  </svg>
                </button>
              </div>
              </div>
              )}
            </div>
          )}
        </div>
        </MaybeSample>
      )}
      </div>

      {composeOpen && (
        <ComposeModal
          preset={preset}
          onClose={() => {
            setComposeOpen(false);
            setPreset(undefined);
          }}
          onSend={sendFromCompose}
        />
      )}

    </div>
  );
}
