"use client";

import Image from "next/image";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { ApiError } from "@/lib/api/client";
import { authApi } from "@/lib/api/auth";
import { parentApi, type ChildConsents, type ParentChild } from "@/lib/api/parent";
import { classesOf } from "./childClasses";
import { holdsEveryConsent } from "./consentHolder";
import { usersApi, type CurrentUser } from "@/lib/api/users";
import { legalHref } from "@/lib/legal/returns";
import { FeedbackPanel } from "@/components/teacher/Shell/FeedbackPanel";

/*
 * D01f PARENT SETTINGS (design 1397ec4) - "the home the Share feedback row
 * (D23) needed" - built REDUCED to rows a real endpoint stands behind (5 Nov
 * check; raised to the hub, rule 10):
 *
 *  - Your account: name and email from `GET /users/me`, read-only - there is
 *    nothing to edit it with here, so it isn't a link.
 *  - Each child, with their school (`/parents/me/children`). The frame's
 *    class ("JSS 2A") isn't on that read, so it's left out.
 *  - Consent & data -> the existing data page (D01c); for a guardian who
 *    didn't give the consent, D01g's "{child}'s data" row instead (see Rows).
 *  - Sign out (`POST /auth/logout`), with the frame's "Signed in as" line.
 *  - Share feedback at the foot: the shared Nevo Feedback panel in its parent
 *    words (`POST /api/v1/feedback`, any signed-in role).
 *
 * Left out, and why:
 *  - "Email updates from the school": there is no school-to-parent stream to
 *    switch. The only notice a parent gets is a consent action, and the server
 *    emails it whatever a preference says - a toggle here would switch nothing.
 *  - "Help - Contact {child}'s school": nothing gives a signed-in parent the
 *    school's phone or email.
 *  - The desktop line "Your account, your child, and how {school} reaches you":
 *    its last part is the email row that isn't here.
 */

type Read =
  | { kind: "loading" }
  | { kind: "failed" }
  /** `consents` null: that read failed, so who holds them isn't known. */
  | { kind: "ready"; me: CurrentUser; children: ParentChild[]; consents: ChildConsents[] | null };

const ROW = "flex items-center justify-between gap-4 px-5 py-4";
const ROW_TITLE = "m-0 text-[15px] font-semibold text-nevo-near-black";
const ROW_SUB = "m-0 mt-0.5 text-[13px] leading-[1.45] text-nevo-near-black/68";

export function ParentSettings() {
  const router = useRouter();
  const [read, setRead] = useState<Read>({ kind: "loading" });
  const [attempt, setAttempt] = useState(0);
  const [feedback, setFeedback] = useState(false);
  const [signingOut, setSigningOut] = useState(false);

  useEffect(() => {
    let alive = true;
    Promise.all([
      usersApi.me(),
      parentApi.myChildren(),
      // Only decides which data row to draw (D01g), so it never holds the page
      // up: failed, the row makes no claim about withdrawing.
      parentApi.myConsents().catch(() => null),
    ])
      .then(([me, children, consents]) => {
        if (alive) setRead({ kind: "ready", me, children, consents });
      })
      .catch((err: unknown) => {
        if (!alive) return;
        // Signed out, or the session ended: the home is where a parent signs in.
        if (err instanceof ApiError && err.status === 401) {
          router.replace("/parent-portal");
          return;
        }
        setRead({ kind: "failed" });
      });
    return () => {
      alive = false;
    };
  }, [attempt, router]);

  const signOut = () => {
    if (signingOut) return;
    setSigningOut(true);
    void authApi.logout().finally(() => router.replace("/parent-sign-in"));
  };

  return (
    <main className="min-h-dvh bg-nevo-cream text-nevo-near-black">
      <div className="flex h-14 items-center border-b border-nevo-near-black/8 px-5 md:h-16 md:px-10 lg:h-[66px] lg:px-12">
        <Image
          src="/brand/nevo-wordmark.png"
          alt="Nevo"
          width={344}
          height={116}
          priority
          className="h-[15px] w-auto"
        />
      </div>
      <div className="px-4 pt-[22px] pb-7 md:px-12 md:pt-9 md:pb-10 lg:py-10">
        <div className="mx-auto w-full md:max-w-[640px] lg:max-w-[820px]">
          <Link href="/parent-portal" className="text-[14px] font-semibold text-nevo-navy hover:opacity-75">
            &larr; Portal home
          </Link>
          <h1 className="m-0 mt-4 text-[24px] font-semibold tracking-[-0.01em]">Settings</h1>

          {read.kind === "loading" ? <div aria-busy="true" className="mt-6 h-48" /> : null}

          {read.kind === "failed" ? (
            <div className="mt-5 rounded-[14px] bg-nevo-cream-elevated px-[22px] py-5 shadow-[0_2px_8px_rgba(0,0,0,0.06)]">
              <p className="m-0 text-[18px] font-semibold">We couldn&rsquo;t load this just now</p>
              <p className="mt-1.5 mb-0 text-[14.5px] leading-[1.55] text-nevo-near-black/68">
                Nothing has changed. Try again in a moment.
              </p>
              <button
                type="button"
                onClick={() => {
                  setRead({ kind: "loading" });
                  setAttempt((a) => a + 1);
                }}
                className="mt-4 cursor-pointer text-[14.5px] font-semibold text-nevo-navy hover:underline"
              >
                Try again
              </button>
            </div>
          ) : null}

          {read.kind === "ready" ? (
            <Rows
              me={read.me}
              kids={read.children}
              consents={read.consents}
              signingOut={signingOut}
              onSignOut={signOut}
              onFeedback={() => setFeedback(true)}
            />
          ) : null}
        </div>
      </div>
      {feedback ? <FeedbackPanel role="parent" onClose={() => setFeedback(false)} /> : null}
    </main>
  );
}

function Rows({
  me,
  kids,
  consents,
  signingOut,
  onSignOut,
  onFeedback,
}: {
  me: CurrentUser;
  kids: ParentChild[];
  consents: ChildConsents[] | null;
  signingOut: boolean;
  onSignOut: () => void;
  onFeedback: () => void;
}) {
  const name = me.displayName?.trim() || [me.firstName, me.lastName].filter(Boolean).join(" ");
  const email = me.email?.trim() || null;
  // One school for every child is the common case; with more than one, the
  // sign-out line names none rather than picking.
  const schools = [...new Set(kids.map((k) => k.schoolName).filter(Boolean))];
  const school = schools.length === 1 ? schools[0] : null;
  const only = kids.length === 1 ? kids[0] : null;
  const dataHref = `/parent-portal/data${only ? `?child=${encodeURIComponent(only.studentId)}` : ""}`;
  /*
   * D01g, THE SAME SETTINGS FOR A SECOND GUARDIAN. The withdrawal route is the
   * consenting guardian's alone, so for anyone else this row says nothing about
   * consent as a permission and never the word withdraw: "{child}'s data" in
   * place of "Consent & data". It's decided for the child the link opens (the
   * data page opens the first child when there's no `?child=`), and only the
   * server's word that every consent held is theirs draws the withdraw line -
   * unknown draws the row that claims nothing.
   *
   * REDUCED: D01g's line goes on "and her account status", which the view it
   * opens draws as Account, Class and Lessons. That view isn't built - the
   * class isn't on the children read and nothing sends "Lessons" (rule 10) -
   * and the page this opens shows no status, so the line stops where it's true.
   * The frame's "her" is the child's name; no pronoun is picked for a child.
   */
  const opened = only ?? kids[0] ?? null;
  const theirs =
    opened === null ||
    holdsEveryConsent(consents?.find((c) => c.studentId === opened.studentId)?.consents);
  const openedName = opened?.firstName?.trim() || null;

  return (
    <>
      <div className="mt-5 overflow-hidden rounded-[14px] bg-nevo-cream-elevated shadow-[0_2px_8px_rgba(0,0,0,0.06)] [&>*+*]:border-t [&>*+*]:border-nevo-near-black/7">
        <div className={ROW}>
          <div className="min-w-0">
            <p className={ROW_TITLE}>Your account</p>
            <p className={ROW_SUB}>{email ? `${name} · ${email}` : name}</p>
          </div>
        </div>
        {kids.map((k) => (
          <div key={k.studentId} className={ROW}>
            <div className="min-w-0">
              <p className={ROW_TITLE}>{k.firstName?.trim() || "Your child"}</p>
              {/* D01g's "JSS 2A · Brightgate Academy" - the class from S12. */}
              {classesOf(k).length > 0 || k.schoolName ? (
                <p className={ROW_SUB}>
                  {[classesOf(k).join(", "), k.schoolName].filter(Boolean).join(" · ")}
                </p>
              ) : null}
            </div>
          </div>
        ))}
        <Link href={dataHref} className={`${ROW} cursor-pointer hover:bg-nevo-navy/[0.04]`}>
          {theirs ? (
            <div className="min-w-0">
              <p className={ROW_TITLE}>Consent &amp; data</p>
              <p className={ROW_SUB}>See, manage or withdraw your consent</p>
            </div>
          ) : (
            <div className="min-w-0">
              <p className={ROW_TITLE}>{`${openedName ?? "Your child"}’s data`}</p>
              {/* D01g's line in full now the page it opens says how the
                  account stands (S12); the frame's "her" is the child's name. */}
              <p className={ROW_SUB}>
                {openedName
                  ? `What Nevo holds about ${openedName}, and how ${openedName}’s account stands today`
                  : "What Nevo holds about your child, and how your child’s account stands today"}
              </p>
            </div>
          )}
          <span aria-hidden className="text-nevo-navy">
            &rarr;
          </span>
        </Link>
      </div>

      <div className="mt-4 overflow-hidden rounded-[14px] bg-nevo-cream-elevated shadow-[0_2px_8px_rgba(0,0,0,0.06)]">
        <button
          type="button"
          onClick={onSignOut}
          disabled={signingOut}
          className={`${ROW} w-full cursor-pointer text-left hover:bg-nevo-navy/[0.04] disabled:cursor-default`}
        >
          <div className="min-w-0">
            <p className={ROW_TITLE}>{signingOut ? "Signing out…" : "Sign out"}</p>
            <p className={ROW_SUB}>
              Signed in as {name}
              {school ? ` · ${school}` : ""}.
            </p>
          </div>
        </button>
      </div>

      {/* D23: the trigger is a quiet row at the foot of settings - never a
          floating button, never a nag. */}
      <button
        type="button"
        onClick={onFeedback}
        className="mt-6 block cursor-pointer text-[14.5px] font-semibold text-nevo-navy hover:underline"
      >
        Share feedback
      </button>
      {/* Privacy & Terms' Entry 4 ("Back to settings"), beside it. */}
      <Link
        href={legalHref("privacy", "parent-settings")}
        className="mt-3 block w-fit cursor-pointer text-[14.5px] font-semibold text-nevo-navy hover:underline"
      >
        Privacy &amp; Terms
      </Link>
    </>
  );
}
