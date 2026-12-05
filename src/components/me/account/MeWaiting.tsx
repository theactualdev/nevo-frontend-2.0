"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/shared";
import { ErrorScreen } from "@/components/shared/SystemScreens";
import { SIGN_IN_OURS_COPY } from "@/components/student/Auth/signInMoments";
import { useStillHere } from "@/hooks/useStillHere";
import { ApiError } from "@/lib/api/client";
import { meAccountApi, type MeConsent } from "@/lib/api/me/account";
import { useServerPause } from "./useServerPause";

const ME_HOME = "/me/home";

/** Frames 52 and 53's words, verbatim (both bodies approved). */
export const ME_WAITING_COPY = {
  heading: "Waiting for your guardian",
  sent: (contact: string) => `We have sent ${contact} a page to read and agree to.`,
  lookAround: "You can take your onboarding and look around while you wait.",
  uploadOnly: "Uploading your own material is the one thing that needs their consent first.",
  fourteen:
    "Your guardian has not answered yet. You can send it again, or use a different email if that one was wrong. Everything you have done so far is saved, and uploading will open as soon as they agree.",
  carryOn: "Carry on",
  resend: "Send it again",
} as const;

/**
 * THE LINE AFTER "SEND IT AGAIN" HAS SENT - HELD (ME-C10). Until it is
 * written the button shows its send while it is out, and settles.
 */
export const ME_WAITING_RESENT_LINE: string | null = null;

/**
 * THE PAUSE LINE - HELD (ME-C10). The server allows one send every two
 * minutes and five a day; inside a pause Send it again rests, as the code
 * screen's resend does, and lifts at the server's moment. `left` is the
 * shared "1 minute" / "5 minutes", or null where the server named no end.
 */
export const ME_WAITING_PAUSE_LINE: ((left: string | null) => string) | null = null;

/**
 * "USE A DIFFERENT EMAIL" - NOT DRAWN (ME-D4, words ME-C10). The frames draw
 * the button; its input, its own-address line and its pause are not drawn or
 * worded, and a button that opens nothing is an untrue state. Frame 53's body
 * tells the learner they can "use a different email", so while the control
 * is missing the fourteen-day body waits with it, and the waiting body -
 * every sentence of it still true at fourteen days - stays.
 */
const CHANGE_CONTACT_DRAWN = false;

/**
 * 52 / 53 GUARDIAN WAITING ON /ME (`Nevo Guardian Waiting Frame`), inside the
 * signed-in shell: the learner is in Nevo while they wait, so the way to look
 * around is the navigation already on the screen.
 *
 * Everything comes from `GET /me/consent`, read on arrival and again whenever
 * the learner comes back to the tab - never on a timer:
 *
 *  - NOTHING HELD BACK (`blocked` empty: granted, or no consent needed)
 *    resolves in place - on to Home, which the gate turns to onboarding if it
 *    is not finished. Nothing is said: the screen simply is not needed.
 *  - The buttons come from `actions`, never from `state` (plan, admin 8):
 *    Send it again for `resend_invite`; Use a different email is not drawn
 *    (above). Carry on is always there.
 *  - The third sentence names upload as "the one thing", so it is said only
 *    when `blocked` is exactly upload.
 *  - NOBODY NAMED (`invite_guardian`, no contact) is not drawn (ME-D4): the
 *    card's every line names a guardian who was sent something. Absence is an
 *    instruction, so the shell stands empty around it until it is.
 *
 * A send's refusals: the pause (above); 409 (already granted, consent not
 * needed, nobody named) means the state moved, so the consent is read again;
 * anything else is the doors' own "ours" line.
 */
export function MeWaiting() {
  const router = useRouter();
  const here = useStillHere();
  const pause = useServerPause();

  const [consent, setConsent] = useState<MeConsent | null>(null);
  const [failure, setFailure] = useState<unknown>(null);
  const [retrying, setRetrying] = useState(false);
  const [sending, setSending] = useState(false);
  const [resent, setResent] = useState(false);
  const [ours, setOurs] = useState(false);
  const reading = useRef(false);

  /** Read consent. `quiet`: a re-read on return, which keeps what is shown if it fails. */
  const read = useCallback(
    (quiet: boolean) => {
      if (reading.current) return;
      reading.current = true;
      meAccountApi.consent().then(
        (next) => {
          reading.current = false;
          if (!here.current) return;
          setFailure(null);
          setRetrying(false);
          setConsent(next);
        },
        (error: unknown) => {
          reading.current = false;
          if (!here.current) return;
          setRetrying(false);
          // An ended session: the client's door is already on its way.
          if (quiet || (error instanceof ApiError && error.status === 401)) return;
          setFailure(error);
        },
      );
    },
    [here],
  );

  useEffect(() => {
    read(false);
    const back = () => {
      if (document.visibilityState === "visible") read(true);
    };
    document.addEventListener("visibilitychange", back);
    return () => document.removeEventListener("visibilitychange", back);
  }, [read]);

  const resolved = consent !== null && consent.blocked.length === 0;
  useEffect(() => {
    if (resolved) router.replace(ME_HOME);
  }, [resolved, router]);

  const resend = async () => {
    if (sending || pause.paused) return;
    setSending(true);
    setResent(false);
    setOurs(false);
    try {
      const next = await meAccountApi.resendGuardianInvite();
      if (!here.current) return;
      setConsent(next);
      setResent(true);
    } catch (cause) {
      if (!here.current) return;
      if (pause.pauseFrom(cause)) return;
      if (cause instanceof ApiError && cause.status === 409) {
        read(true);
        return;
      }
      // An ended session: the client's door is already on its way.
      if (cause instanceof ApiError && cause.status === 401) return;
      setOurs(true);
    } finally {
      if (here.current) setSending(false);
    }
  };

  if (failure !== null) {
    return (
      <ErrorScreen
        error={failure}
        mark={false}
        retrying={retrying}
        retry={() => {
          setRetrying(true);
          read(false);
        }}
      />
    );
  }

  const contact = consent?.guardianContact?.trim() ?? "";
  if (!consent || resolved || !contact) return null;

  const fourteen = CHANGE_CONTACT_DRAWN && consent.state === "dormant";
  const uploadOnly = consent.blocked.length === 1 && consent.blocked[0] === "upload";
  const body = fourteen
    ? ME_WAITING_COPY.fourteen
    : [
        ME_WAITING_COPY.sent(contact),
        ME_WAITING_COPY.lookAround,
        uploadOnly ? ME_WAITING_COPY.uploadOnly : null,
      ]
        .filter(Boolean)
        .join(" ");
  const canResend = consent.actions.includes("resend_invite");
  const pauseLine =
    pause.paused && ME_WAITING_PAUSE_LINE ? ME_WAITING_PAUSE_LINE(pause.left) : null;
  const resentLine = resent && !pause.paused ? ME_WAITING_RESENT_LINE : null;
  const line = ours ? SIGN_IN_OURS_COPY : (pauseLine ?? resentLine);

  return (
    <div className="flex flex-1 items-center justify-center px-5 pb-12 md:px-11 md:pb-11 xl:px-[52px] xl:pb-[52px]">
      <section
        aria-labelledby="me-waiting-heading"
        className="flex w-full max-w-[480px] flex-col items-start rounded-xl bg-nevo-cream-elevated px-6 py-7 text-left shadow-[0_2px_8px_rgba(0,0,0,0.06)] md:px-8 md:py-[34px]"
      >
        <span
          aria-hidden="true"
          className="flex size-11 flex-none items-center justify-center rounded-full bg-nevo-violet/20"
        >
          <span className="block size-3 rounded-full bg-nevo-navy motion-safe:animate-nevo-dot-pulse" />
        </span>
        <h1
          id="me-waiting-heading"
          className="mt-5 text-[21px] font-semibold tracking-[-0.012em] text-nevo-near-black md:text-2xl"
        >
          {ME_WAITING_COPY.heading}
        </h1>
        <p className="mt-2.5 text-base leading-[1.68] [overflow-wrap:anywhere] text-pretty text-nevo-near-black md:text-[17px] xl:text-lg">
          {body}
        </p>
        <div className="mt-[26px] flex w-full flex-col items-stretch gap-2.5 md:flex-row md:items-center md:gap-3">
          <Button asChild className="h-[50px] px-6 text-[15.5px] font-medium">
            <Link href={ME_HOME}>{ME_WAITING_COPY.carryOn}</Link>
          </Button>
          {canResend ? (
            <Button
              type="button"
              variant="ghost"
              loading={sending}
              disabled={pause.paused}
              aria-busy={sending || undefined}
              onClick={() => void resend()}
              className="h-[50px] px-[18px] text-[15.5px] font-medium"
            >
              {ME_WAITING_COPY.resend}
            </Button>
          ) : null}
        </div>
        {line ? (
          <p
            role={ours ? "alert" : "status"}
            className="mt-3.5 w-full rounded-[10px] bg-nevo-violet/14 px-4 py-3.5 text-[14.5px] leading-[1.5] text-nevo-violet-text"
          >
            {line}
          </p>
        ) : null}
      </section>
    </div>
  );
}
