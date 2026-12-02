"use client";

import Link from "next/link";
import { useState } from "react";
import { MOCK_TEACHER } from "@/components/teacher/Shell/teacherNav";
import { useHasSession } from "@/hooks/useHasSession";
import { useCurrentUser } from "@/hooks/useCurrentUser";
import { useTeacherClasses } from "@/hooks/useTeacherClasses";
import {
  GOOD_TO_KNOW,
  HOME_ACTIVITY,
  HOME_FLAGS,
} from "@/lib/mocks/teacherHome";
import { SAMPLE_PULSE } from "@/lib/mocks/teacherIntelligence";
import { cn } from "@/lib/utils";
import { useTeacherFlags } from "@/hooks/useTeacherFlags";
import { useTeacherHome } from "@/hooks/useTeacherHome";
import { SampleRegion } from "@/components/shared/SampleRegion";
import { ReadFailed } from "@/components/teacher/shared/ReadFailed";
import { LiveClassPulse } from "./LiveClassPulse";
import { LiveFlagCard } from "./LiveFlagCard";
import { HomeClasses } from "./HomeClasses";
import { FlagCard } from "./FlagCard";

/**
 * Teacher Home (C03 / `Nevo Teacher Home` frame) - the 10-second scan: date +
 * greeting, "Worth your attention" flags (or the calm no-flags card), one
 * good-to-know note, the class trio, recent activity, and the Ask Nevo drawer.
 * Content column caps at 1040px centred, inner 940px.
 *
 * The flags, the class trio and the activity list are live.
 * The page reads what it has to decide what it is honestly allowed to say:
 *
 *   - a real teacher with no classes gets the greeting and a line saying so,
 *     and the sections simply are not there. C14 draws no Home empty state, so
 *     rather than invent one this follows its stated principle for the quiet
 *     Insights week: "it isn't drawn as empty, the section simply isn't there".
 *   - the flags are LIVE, from `/api/intelligence/flags`. An empty list is a
 *     real calm morning and gets C03's own no-flags card, not fixtures - which
 *     is the whole point: "nothing needs you" is only reassuring if it is true.
 *   - the pulse and the activity list are live too, from
 *     `GET /api/v1/teachers/me/home` - the endpoint backend shipped against
 *     the blockers list. The pulse prints the engine's own word per metric
 *     (B-6, 14 Oct), never a band of ours, and repeats per class because that
 *     is how it arrives; see `LiveClassPulse`.
 *   - the greeting uses the teacher's real name, from `GET /api/v1/users/me`,
 *     and falls back to a nameless welcome rather than the fixture persona.
 *   - the SCHOOL CODE sits beside it (C03, 30 Sep), from the same read's
 *     `school.code`, because it is what a teacher now reads out to a class:
 *     children sign in with it and their own Student ID. It replaced the
 *     class code. No code, no box - and never on the signed-out walkthrough,
 *     where a sample code would be one a child could type.
 *
 */

const SECTION_H =
  "text-[13.5px] font-semibold tracking-[0.04em] text-nevo-near-black/55 uppercase xl:text-sm";

/**
 * "Wednesday, 10 July", as the Build Lock fixes it - with the comma, which
 * en-GB's own long format leaves out.
 */
function todayLine(): string {
  const now = new Date();
  const weekday = now.toLocaleDateString("en-GB", { weekday: "long" });
  const dayMonth = now.toLocaleDateString("en-GB", {
    day: "numeric",
    month: "long",
  });
  return `${weekday}, ${dayMonth}`;
}

export function TeacherHome() {
  const { classes, liveClasses, live } = useTeacherClasses();
  // Live and genuinely empty - not merely "the fixtures did not match".
  const noClasses = live && classes.length === 0 && liveClasses.length === 0;
  // A teacher whose classes failed to load is still not the fixture persona.
  const signedIn = useHasSession();
  // Null while it loads, and if the profile call fails - both greet without a
  // name rather than borrowing one.
  const identity = useCurrentUser();
  const greetName = signedIn ? identity?.name : MOCK_TEACHER.name;
  /*
   * C03, A NEW TEACHER WITH NO CLASSES (drawn 5 Nov; audit tc-023): "Welcome
   * to Nevo", the school above it in place of the date, no school code, and
   * the one forward step - the lesson library. It greeted "Welcome back" with
   * a line of ours and nothing to press. The school is named where the
   * profile has it; without it, "your school".
   */
  const school = signedIn ? identity?.school?.trim() || null : null;
  const schoolName = school ?? "your school";
  // Live flags, with the fixtures reserved for the designed screens and the
  // failure fallback. A teacher with no classes has nothing to flag either way.
  const {
    flags: liveFlags,
    live: flagsLive,
    failed: flagsFailed,
    loading: flagsLoading,
    complete: flagsComplete,
  } = useTeacherFlags();
  const {
    pulse,
    activity,
    live: homeLive,
    failed: homeFailed,
  } = useTeacherHome();
  // Fixtures back the signed-out walkthrough ONLY. Signed in, a failed read
  // says it failed (Lydia, SCRUM-200, 28 Oct): a sample standing in for a
  // teacher's own morning "is invented data presented as real".
  const showFixtureHome = !homeLive && !signedIn;
  const showFixtureFlags = !flagsLive && !signedIn;
  const homeUnread = signedIn && homeFailed && !homeLive;
  const flagsUnread = signedIn && flagsFailed && !flagsLive;
  // A flag Learning Support has seen leaves Home: the section is what still
  // needs this teacher. The roster keeps its marker (Lydia, 7 Nov).
  const open = noClasses ? [] : liveFlags.filter((f) => !f.acknowledged);
  /*
   * A card this teacher has marked as seen leaves THEIR Home (Lydia, 13 Oct:
   * "clears the card from their own view only"; 16 Nov: "Mark as seen"). The
   * ones marked on this visit leave at once - the server has them, and the
   * next read would leave them out too.
   */
  const [seenHere, setSeenHere] = useState<ReadonlySet<string>>(() => new Set());
  const flags = open.filter((f) => !f.seenByMe && !seenHere.has(f.id));
  /*
   * SEEN IS NOT RESOLVED (4 Nov sweep; Lydia, 16 Nov: "It marks seen, not
   * resolved, and the flag stays until it resolves"). The cards this teacher
   * has marked leave their Home, but the flags are still open. With every one
   * gone, Home said "Nothing needs you right now. Everyone's moving along at
   * their own pace" over children Nevo had flagged - and "Everything else is
   * running smoothly" beside the cards still waiting.
   */
  const seenOpen = open.length - flags.length;
  const fixtureFlags = noClasses || !showFixtureFlags ? [] : HOME_FLAGS;
  const flagCount = flags.length + fixtureFlags.length;
  const hasFlags = flagCount > 0;

  return (
    /* C19 B1 on a phone: 18px edges under the app bar, which names the page. */
    <div className="mx-auto w-full max-w-[1040px] px-[38px] py-[34px] max-md:px-[18px] max-md:pt-1.5 max-md:pb-[22px] xl:px-[52px] xl:py-11">
      <div className="mx-auto max-w-[940px]">
        <div className="flex items-start justify-between gap-[18px] xl:gap-6">
          <div className="min-w-0">
            {/* B1 draws no date line and no school code: on a phone this
                is a page a notification opened, finished one-handed. */}
            <span className="text-[13px] text-nevo-near-black/55 max-md:hidden xl:text-[13.5px]">
              {noClasses && school ? school : todayLine()}
            </span>
            <h1 className="mt-1 text-[23px] font-semibold tracking-[-0.015em] text-nevo-near-black max-md:mt-1 max-md:text-[22px] xl:text-[26px]">
              {noClasses
                ? greetName
                  ? `Welcome to Nevo, ${greetName}`
                  : "Welcome to Nevo"
                : greetName
                  ? `Welcome back, ${greetName}`
                  : "Welcome back"}
            </h1>
          </div>
          {/* C03's new teacher draws no school code: there is no class yet
              for a child to sign in to. */}
          {signedIn && identity?.schoolCode && !noClasses && (
            <div className="flex shrink-0 flex-col items-end gap-1 rounded-[12px] bg-nevo-cream-elevated px-3.5 py-2.5 shadow-[0_2px_8px_rgba(0,0,0,0.06)] max-md:hidden xl:px-4 xl:py-3">
              <span className="text-xs font-semibold tracking-[0.05em] text-nevo-near-black/55 uppercase">
                School code
              </span>
              <span className="font-mono text-lg font-semibold tracking-[0.14em] text-nevo-navy xl:text-xl">
                {identity.schoolCode}
              </span>
            </div>
          )}
        </div>
        {/* The frame's line says "Three things"; the real count is whatever
            the flags endpoint returned. */}
        {/* The count is said only when it is the whole count. A fixture
            count is the walkthrough's own; a live one needs every page. */}
        {hasFlags && (fixtureFlags.length > 0 || flagsComplete) && (
          <>
            <p className="mt-2 hidden text-[15.5px] leading-[1.55] text-nevo-near-black/60 xl:block">
              {`${flagCount} ${flagCount === 1 ? "thing is" : "things are"} worth your eye before first period.`}
              {seenOpen === 0 && " Everything else is running smoothly."}
            </p>
            {/* B1's shorter line, for a phone. */}
            <p className="mt-1.5 text-[14px] leading-[1.5] text-nevo-near-black/60 md:hidden">
              {`${flagCount} ${flagCount === 1 ? "thing is" : "things are"} worth your eye.`}
              {seenOpen === 0 && " Everything else is steady."}
            </p>
          </>
        )}

        {noClasses && (
          <>
            {/* Desktop only: the tablet frame draws no line under the name. */}
            <p className="mt-2 hidden max-w-[560px] text-[15.5px] leading-[1.55] text-nevo-near-black/60 xl:block">
              You&rsquo;re all set up. There&rsquo;s nothing waiting on you yet.
            </p>
            <div className="flex min-h-[520px] items-center justify-center py-10 xl:min-h-[600px]">
              <div className="max-w-[420px] text-center xl:max-w-[460px]">
                <span className="inline-flex size-[60px] items-center justify-center rounded-full bg-nevo-violet/20 text-nevo-navy xl:size-[68px]">
                  <svg
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="1.8"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    aria-hidden
                    className="size-[26px] xl:size-[30px]"
                  >
                    <path d="M4 5a2 2 0 0 1 2-2h5v18H6a2 2 0 0 0-2 2z" />
                    <path d="M20 5a2 2 0 0 0-2-2h-5v18h5a2 2 0 0 1 2 2z" />
                  </svg>
                </span>
                <h2 className="mt-[18px] text-[19px] font-semibold text-nevo-near-black xl:mt-[22px] xl:text-[21px]">
                  No classes yet
                </h2>
                {/* The tablet frame's one sentence, and the desktop's two. */}
                <p className="mt-[9px] text-[14.5px] leading-[1.55] text-pretty text-nevo-near-black/66 xl:hidden">
                  {`Your classes appear here as soon as ${schoolName} adds you. In the meantime you can start building your lesson library.`}
                </p>
                <p className="mt-2.5 hidden text-[15px] leading-[1.6] text-pretty text-nevo-near-black/66 xl:block">
                  {`Your classes will appear here as soon as ${schoolName} adds you to them. You don${"’"}t need to do anything for that.`}
                </p>
                <p className="mt-3 hidden text-[15px] leading-[1.6] text-pretty text-nevo-near-black/66 xl:block">
                  In the meantime you can start building your lesson library -
                  anything you prepare now is ready to assign the moment your
                  classes arrive.
                </p>
                <Link
                  href="/teacher/lessons"
                  className="mt-5 inline-flex h-[46px] cursor-pointer items-center gap-2 rounded-[10px] bg-nevo-navy px-[22px] text-[14.5px] font-semibold text-nevo-cream transition-[filter] hover:brightness-108 xl:mt-6 xl:h-12 xl:px-6 xl:text-[15px]"
                >
                  Go to my lesson library
                  <svg
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2.2"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    aria-hidden
                    className="size-[15px] xl:size-4"
                  >
                    <path d="M5 12h14M13 6l6 6-6 6" />
                  </svg>
                </Link>
              </div>
            </div>
          </>
        )}

        {/* C16a: the pulse leads - class weather first, specifics below.
            Not on a phone: C19's B1 is the greeting and "Worth your
            attention" alone, the page a notification opens. */}
        <div className="max-md:hidden">
        {!noClasses &&
          (homeLive
            ? pulse.map((p) => <LiveClassPulse key={p.classId} pulse={p} />)
            : homeUnread
              ? (
                  // One card for both: the pulse and the activity list are
                  // one read, so they fail together.
                  <ReadFailed
                    title="We couldn’t load your class activity just now"
                    body="The class pulse and recent activity show here. Nothing has changed for your students. Try again in a moment."
                    className="mt-[22px] xl:mt-[26px]"
                  />
                )
            : showFixtureHome && (
                /*
                 * MARKED, so the signed-in e2e walk, which asserts zero
                 * sample marks on /teacher/dashboard, can see it. The sample
                 * goes through the live component, in the words backend
                 * really sends.
                 */
                <SampleRegion kind="teacher:home-pulse">
                  <LiveClassPulse pulse={SAMPLE_PULSE} />
                </SampleRegion>
              ))}
        </div>

        {/* All of this is class-derived. With no classes there is nothing
            truthful to put here - including the calm no-flags card, which
            would claim everyone is moving along. */}
        {!noClasses && (
          <>
            {flagsLoading ? (
              /*
               * C03's FIRST LOAD, which was never built - so for the whole
               * 1-6 seconds the flags take, a teacher was told "Nothing needs
               * you right now" over a morning that may have three children in
               * it. Rule 5: not knowing yet is not knowing nothing.
               *
               * The frame's own shape: a 200px heading bar and three 118px
               * cards, no copy.
               */
              <div aria-busy="true" aria-label="Loading what needs your attention">
                <div className="mt-[26px] h-[13px] w-[180px] rounded-[10px] bg-nevo-near-black/9 xl:mt-8 xl:h-3.5 xl:w-[200px]" />
                <div className="mt-3.5 flex flex-col gap-3 xl:mt-4 xl:gap-3.5">
                  {[0, 1, 2].map((i) => (
                    <div
                      key={i}
                      className="h-[118px] animate-pulse rounded-[12px] border border-nevo-near-black/5 bg-nevo-near-black/5"
                    />
                  ))}
                </div>
              </div>
            ) : flagsUnread && !hasFlags ? (
              /*
               * NOT THE CALM CARD. "Nothing needs you right now" over a read
               * that never answered is the claim C03 exists to make only
               * when it is true - and not the sample children either.
               */
              <ReadFailed
                title="We couldn’t load what needs your attention just now"
                className="mt-[22px] xl:mt-[26px]"
              />
            ) : hasFlags ? (
              <>
                <div className="mt-[26px] flex items-center gap-2.5 xl:mt-8">
                  <h3 className={SECTION_H}>Worth your attention</h3>
                  <span className="rounded-full bg-nevo-near-black/10 px-2 py-0.5 text-[12px] text-nevo-near-black/70 xl:px-[9px] xl:text-[12.5px]">
                    {flagCount}
                  </span>
                </div>
                <div className="mt-3.5 flex flex-col gap-3 xl:mt-4 xl:gap-3.5">
                  {flags.map((flag) => (
                    <LiveFlagCard
                      key={flag.id}
                      flag={flag}
                      onSeen={(id) => setSeenHere((s) => new Set(s).add(id))}
                    />
                  ))}
                  {fixtureFlags.length > 0 && (
                    <SampleRegion kind="teacher:home-flags">
                      {fixtureFlags.map((flag) => (
                        <FlagCard key={flag.id} flag={flag} />
                      ))}
                    </SampleRegion>
                  )}
                </div>

                {/* Good to know - a quiet win, never a flag. Fixture prose, so
                    it does not sit beside live flags pretending to be theirs. */}
                {fixtureFlags.length > 0 && (
                <SampleRegion kind="teacher:home-good-to-know">
                <div className="mt-[22px] hidden max-w-[660px] items-start gap-3 rounded-[12px] bg-nevo-violet/14 px-[18px] py-4 xl:flex">
                  <span className="mt-px shrink-0 text-nevo-navy">
                    <svg
                      width="18"
                      height="18"
                      viewBox="0 0 24 24"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="1.9"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      aria-hidden
                    >
                      <path d="M12 3a5 5 0 0 0-3 9c.6.5 1 1.2 1 2h4c0-.8.4-1.5 1-2a5 5 0 0 0-3-9z" />
                      <path d="M10 20h4" />
                    </svg>
                  </span>
                  <p className="text-[14.5px] leading-[1.55] text-nevo-near-black/78">
                    <strong className="font-semibold text-nevo-near-black">
                      Good to know:
                    </strong>{" "}
                    {GOOD_TO_KNOW}
                  </p>
                </div>
                </SampleRegion>
                )}
              </>
            ) : (
              // Calm morning - nothing flagged (C03 no-flags state)
              <div className="mt-[22px] flex max-w-none items-center gap-3.5 rounded-[12px] bg-nevo-cream-elevated px-[22px] py-5 shadow-elevation-1 xl:mt-[26px] xl:max-w-[660px] xl:gap-4 xl:px-[26px] xl:py-6">
                <span className="flex size-11 shrink-0 items-center justify-center rounded-full bg-nevo-violet/24 text-nevo-navy xl:size-12">
                  <svg
                    width="22"
                    height="22"
                    className="xl:size-6"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    aria-hidden
                  >
                    <path d="M20 6L9 17l-5-5" />
                  </svg>
                </span>
                {seenOpen > 0 ? (
                  /* Every card marked as seen, the flags still open: say only
                     that. Opening a card no longer marks it (11 Nov), so
                     "You've opened everything" stopped being true. */
                  <div>
                    <h3 className="text-[16px] font-semibold text-nevo-near-black xl:text-[17px]">
                      You&rsquo;ve marked everything waiting for you as seen
                    </h3>
                    <p className="mt-[5px] text-sm leading-[1.5] text-nevo-near-black/66 xl:text-[14.5px]">
                      They&rsquo;re still on each child&rsquo;s page. We&rsquo;ll
                      let you know when something new is worth a look.
                    </p>
                  </div>
                ) : (
                  <div>
                    <h3 className="text-[16px] font-semibold text-nevo-near-black xl:text-[17px]">
                      Nothing needs you right now
                    </h3>
                    <p className="mt-[5px] text-sm leading-[1.5] text-nevo-near-black/66 xl:text-[14.5px]">
                      Everyone&rsquo;s moving along at their own pace. We&rsquo;ll
                      let you know the moment something&rsquo;s worth a look.
                    </p>
                  </div>
                )}
              </div>
            )}

            {/* B1 again: classes and activity are the tablet's and the
                desktop's. */}
            <div className="max-md:hidden">
            <h3 className={cn(SECTION_H, "mt-[30px] xl:mt-10")}>My classes</h3>
            <HomeClasses />

            {(homeLive ? activity.length > 0 : showFixtureHome) && (
              <h3 className={cn(SECTION_H, "mt-[26px] xl:mt-9")}>
                Recent activity
              </h3>
            )}
            {homeLive && activity.length > 0 && (
              <div className="mt-3.5 overflow-hidden rounded-[12px] bg-nevo-cream-elevated shadow-elevation-1 xl:mt-4">
                {activity.map((a, i) => {
                  const Row = a.href ? Link : "div";
                  return (
                    <Row
                      key={a.id}
                      href={a.href ?? "#"}
                      className={cn(
                        "flex items-center justify-between gap-4 px-[22px] py-4",
                        a.href &&
                          "cursor-pointer transition-[filter] hover:brightness-[0.985]",
                        i < activity.length - 1 &&
                          "border-b border-nevo-near-black/7",
                      )}
                    >
                      <div className="flex min-w-0 flex-col">
                        <span className="text-[14.5px] font-semibold text-nevo-near-black xl:text-[15.5px]">
                          {a.title}
                        </span>
                        <span className="mt-[3px] text-[12px] text-nevo-near-black/55 xl:text-[13px]">
                          {[a.detail, a.when].filter(Boolean).join(" · ")}
                        </span>
                      </div>
                      {/*
                        HOW FAR THE CLASS GOT, which this row could not show
                        until 17 Sep because both fields were missing from the
                        client type and the poll dropped them. The sample row
                        below has drawn a bar and "{done} of {total} done"
                        throughout, so the LIVE list was strictly poorer than
                        the fallback.
                        
                        A SEPARATE ELEMENT, not interpolated into the line
                        above. Both values are nullable, and frontend section 6
                        is explicit: "values that may be null render as separate
                        elements that disappear when absent." Interpolating them
                        is how "null times" happened.
                        
                        Both or neither: a total with no completed count, or the
                        reverse, is not a fraction and must not be drawn as one.
                      */}
                      {a.completedCount != null && a.totalCount != null && (
                        <div className="flex shrink-0 items-center gap-3 xl:gap-3.5">
                          <div className="h-1.5 w-[90px] overflow-hidden rounded-full bg-nevo-navy/14 xl:w-[130px]">
                            <span
                              className="block h-full rounded-full bg-nevo-navy"
                              style={{
                                // Guarded: a class of nobody is 0/0 on the
                                // wire, and 0/0 is NaN, which renders as a
                                // broken bar rather than an empty one.
                                width: `${a.totalCount > 0 ? Math.round((a.completedCount / a.totalCount) * 100) : 0}%`,
                              }}
                            />
                          </div>
                          <span className="w-[96px] text-right text-[13px] text-nevo-near-black/68 xl:w-[120px] xl:text-sm">
                            {`${a.completedCount} of ${a.totalCount} done`}
                          </span>
                        </div>
                      )}
                    </Row>
                  );
                })}
              </div>
            )}

            {showFixtureHome && (
            <SampleRegion kind="teacher:home-activity">
            <div className="mt-3.5 overflow-hidden rounded-[12px] bg-nevo-cream-elevated shadow-elevation-1 xl:mt-4">
              {HOME_ACTIVITY.map((a, i) => (
                <Link
                  key={a.lesson}
                  href={a.href}
                  className={cn(
                    "flex cursor-pointer items-center justify-between gap-4 px-[22px] py-4 transition-[filter] hover:brightness-[0.985]",
                    i < HOME_ACTIVITY.length - 1 &&
                      "border-b border-nevo-near-black/7",
                  )}
                >
                  <div className="flex min-w-0 flex-col">
                    <span className="text-[14.5px] font-semibold text-nevo-near-black xl:text-[15.5px]">
                      {a.lesson}
                    </span>
                    <span className="mt-[3px] text-[12px] text-nevo-near-black/55 xl:text-[13px]">
                      {a.klass} · {a.when}
                    </span>
                  </div>
                  <div className="flex shrink-0 items-center gap-3 xl:gap-3.5">
                    <div className="h-1.5 w-[90px] overflow-hidden rounded-full bg-nevo-navy/14 xl:w-[130px]">
                      <span
                        className="block h-full rounded-full bg-nevo-navy"
                        style={{
                          width: `${Math.round((a.done / a.total) * 100)}%`,
                        }}
                      />
                    </div>
                    <span className="w-[96px] text-right text-[13px] text-nevo-near-black/68 xl:w-[120px] xl:text-sm">
                      {a.done} of {a.total} done
                    </span>
                  </div>
                </Link>
              ))}
            </div>
            </SampleRegion>
            )}
            </div>
          </>
        )}
      </div>
    </div>
  );
}
