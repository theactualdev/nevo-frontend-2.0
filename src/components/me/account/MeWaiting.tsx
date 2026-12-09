"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/shared";
import { ErrorScreen } from "@/components/shared/SystemScreens";
import { SIGN_IN_OURS_COPY } from "@/components/student/Auth/signInMoments";
import { useStillHere } from "@/hooks/useStillHere";
import { ApiError, apiErrorCode } from "@/lib/api/client";
import { meAccountApi, type MeConsent } from "@/lib/api/me/account";
import { MeField } from "./MeField";
import { useServerPause } from "./useServerPause";

const ME_HOME = "/me/home";

/**
 * Frames 52 and 53's words, verbatim (both bodies approved), and Lydia's
 * five states (8 Dec, her section 13 / M8). The field's label is frame 50's
 * own guardian field, the same address asked for the same reason; a
 * malformed one gets the line she gave that field (§23, M34), and the
 * learner's own address the line she made the same in both places.
 */
export const ME_WAITING_COPY = {
  heading: "Waiting for your guardian",
  sent: (contact: string) => `We have sent ${contact} a page to read and agree to.`,
  lookAround: "You can take your onboarding and look around while you wait.",
  uploadOnly: "Uploading your own material is the one thing that needs their consent first.",
  fourteen:
    "Your guardian has not answered yet. You can send it again, or use a different email if that one was wrong. Everything you have done so far is saved, and uploading will open as soon as they agree.",
  carryOn: "Carry on",
  resend: "Send it again",
  different: "Use a different email",
  nobodyNamed: "We need a parent or guardian's email address to go on.",
  field: "Your parent or guardian's email",
  sendDifferent: "Send it to a different address",
  resent: "Sent again.",
  /** `left` is the shared "1 minute" / "5 minutes", to the server's `retryAt`. */
  paused: (left: string) => `You can send again in ${left}.`,
  ownAddress: "Use a parent or guardian's address, not your own.",
  notAnEmail: "Enter an email address.",
} as const;

/**
 * NOBODY NAMED YET: THE SEND BUTTON'S WORD - HELD (asked of Lydia through the
 * Hub, 8 Dec). Her line and the field are built; with no word for the button
 * the state stays undrawn, so the line never stands without a way to act on it.
 */
export const ME_WAITING_NAME_BUTTON: string | null = null;

/** Enough of an address to send: something, an @, something, a dot, something. */
const LOOKS_LIKE_EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

type FieldLine = "ownAddress" | "notAnEmail" | null;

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
 *    Send it again for `resend_invite`, Use a different email for
 *    `change_contact`. Carry on is always there.
 *  - The third sentence names upload as "the one thing", so it is said only
 *    when `blocked` is exactly upload. 53's body replaces 52's once the server
 *    says `dormant`, and only where the different-email control is drawn,
 *    since 53 offers it.
 *  - NOBODY NAMED (`invite_guardian`, no contact): Lydia's line and the field
 *    to name one, sent with `POST /me/guardian-invite` - held until its
 *    button has a word (above).
 *
 * Use a different email opens the same field, sent the same way: the server
 * replaces the guardian named and kills the old link. Once it answers, the
 * body names the new address.
 *
 * A send's refusals: the server's pause (one send every two minutes, five a
 * day; 429 `too_many_attempts` with `retryAt`) rests every send and says when
 * it ends; 422 `guardian_contact_is_learner` marks the field with the
 * own-address line; 409 (already granted, consent not needed, nobody named)
 * means the state moved, so the consent is read again; anything else is the
 * doors' own "ours" line.
 */
export function MeWaiting() {
  const router = useRouter();
  const here = useStillHere();
  const pause = useServerPause();

  const [consent, setConsent] = useState<MeConsent | null>(null);
  const [failure, setFailure] = useState<unknown>(null);
  const [retrying, setRetrying] = useState(false);
  const [sending, setSending] = useState<"resend" | "name" | null>(null);
  const [resent, setResent] = useState(false);
  const [ours, setOurs] = useState(false);
  const [changing, setChanging] = useState(false);
  const [address, setAddress] = useState("");
  const [blank, setBlank] = useState(false);
  const [fieldLine, setFieldLine] = useState<FieldLine>(null);
  const reading = useRef(false);
  const field = useRef<HTMLInputElement>(null);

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

  useEffect(() => {
    if (changing) field.current?.focus();
  }, [changing]);

  /** A send that did not go: the pause, a moved state, or ours. */
  const refused = (cause: unknown) => {
    if (pause.pauseFrom(cause)) return;
    if (cause instanceof ApiError && cause.status === 409) {
      read(true);
      return;
    }
    // An ended session: the client's door is already on its way.
    if (cause instanceof ApiError && cause.status === 401) return;
    setOurs(true);
  };

  const resend = async () => {
    if (sending || pause.paused) return;
    setSending("resend");
    setResent(false);
    setOurs(false);
    try {
      const next = await meAccountApi.resendGuardianInvite();
      if (!here.current) return;
      setConsent(next);
      setResent(true);
    } catch (cause) {
      if (!here.current) return;
      refused(cause);
    } finally {
      if (here.current) setSending(null);
    }
  };

  const name = async (e: React.FormEvent) => {
    e.preventDefault();
    if (sending || pause.paused) return;
    const contact = address.trim();
    setResent(false);
    setOurs(false);
    if (!contact) {
      setBlank(true);
      setFieldLine(null);
      return;
    }
    if (!LOOKS_LIKE_EMAIL.test(contact)) {
      setFieldLine("notAnEmail");
      return;
    }
    setSending("name");
    try {
      const next = await meAccountApi.inviteGuardian(contact);
      if (!here.current) return;
      setConsent(next);
      setChanging(false);
      setAddress("");
    } catch (cause) {
      if (!here.current) return;
      const code = cause instanceof ApiError ? apiErrorCode(cause.detail) : null;
      if (cause instanceof ApiError && cause.status === 422) {
        if (code === "guardian_contact_is_learner") setFieldLine("ownAddress");
        // The server's own check of the address (`EmailStr`): no code.
        else if (code === null) setFieldLine("notAnEmail");
        else setOurs(true);
        return;
      }
      refused(cause);
    } finally {
      if (here.current) setSending(null);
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

  if (!consent || resolved) return null;
  const contact = consent.guardianContact?.trim() ?? "";
  const nobodyNamed = !contact && consent.actions.includes("invite_guardian");
  if (!contact && !(nobodyNamed && ME_WAITING_NAME_BUTTON)) return null;

  const canResend = Boolean(contact) && consent.actions.includes("resend_invite");
  const canChange = Boolean(contact) && consent.actions.includes("change_contact");
  const fourteen = canChange && consent.state === "dormant";
  const uploadOnly = consent.blocked.length === 1 && consent.blocked[0] === "upload";
  const body = nobodyNamed
    ? ME_WAITING_COPY.nobodyNamed
    : fourteen
      ? ME_WAITING_COPY.fourteen
      : [
          ME_WAITING_COPY.sent(contact),
          ME_WAITING_COPY.lookAround,
          uploadOnly ? ME_WAITING_COPY.uploadOnly : null,
        ]
          .filter(Boolean)
          .join(" ");
  const pauseLine = pause.paused && pause.left ? ME_WAITING_COPY.paused(pause.left) : null;
  const resentLine = resent && !pause.paused ? ME_WAITING_COPY.resent : null;
  const line = ours ? SIGN_IN_OURS_COPY : (pauseLine ?? resentLine);
  const formOpen = nobodyNamed || (canChange && changing);
  const invalid = blank || fieldLine !== null;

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
          className="mt-5 text-[21px] leading-[normal] font-semibold tracking-[-0.012em] text-nevo-near-black md:text-2xl"
        >
          {ME_WAITING_COPY.heading}
        </h1>
        <p className="mt-2.5 text-base leading-[1.68] [overflow-wrap:anywhere] text-pretty text-nevo-near-black md:text-[17px] xl:text-lg">
          {body}
        </p>
        <div className="mt-[26px] flex w-full flex-col items-stretch gap-2.5 md:flex-row md:flex-wrap md:items-center md:gap-3">
          <Button asChild className="h-[50px] px-6 text-[15.5px] font-medium">
            <Link href={ME_HOME}>{ME_WAITING_COPY.carryOn}</Link>
          </Button>
          {canResend ? (
            <Button
              type="button"
              variant="ghost"
              loading={sending === "resend"}
              disabled={pause.paused}
              aria-busy={sending === "resend" || undefined}
              onClick={() => void resend()}
              className="h-[50px] px-[18px] text-[15.5px] font-medium"
            >
              {ME_WAITING_COPY.resend}
            </Button>
          ) : null}
          {canChange ? (
            <Button
              type="button"
              variant="ghost"
              aria-expanded={changing}
              aria-controls="me-waiting-name"
              onClick={() => {
                setChanging((open) => !open);
                setBlank(false);
                setFieldLine(null);
              }}
              className="h-[50px] px-[18px] text-[15.5px] font-medium"
            >
              {ME_WAITING_COPY.different}
            </Button>
          ) : null}
        </div>
        {formOpen ? (
          <form
            id="me-waiting-name"
            noValidate
            onSubmit={(e) => void name(e)}
            className="mt-5 flex w-full flex-col items-stretch"
          >
            <MeField
              ref={field}
              inset
              label={ME_WAITING_COPY.field}
              name="guardianContact"
              type="email"
              autoComplete="off"
              inputMode="email"
              value={address}
              invalid={invalid}
              aria-describedby={fieldLine ? "me-waiting-field-line" : undefined}
              onChange={(e) => {
                setAddress(e.target.value);
                setBlank(false);
                setFieldLine(null);
              }}
              className="max-w-none"
            />
            {fieldLine ? (
              <p
                id="me-waiting-field-line"
                role="alert"
                className="mt-2.5 w-full rounded-[10px] bg-nevo-violet/14 px-4 py-3 text-[14.5px] leading-[1.5] text-nevo-violet-text"
              >
                {ME_WAITING_COPY[fieldLine]}
              </p>
            ) : null}
            <Button
              type="submit"
              variant="secondary"
              loading={sending === "name"}
              disabled={pause.paused}
              aria-busy={sending === "name" || undefined}
              className="mt-3 h-[50px] px-6 text-[15.5px] font-medium md:self-start"
            >
              {nobodyNamed ? ME_WAITING_NAME_BUTTON : ME_WAITING_COPY.sendDifferent}
            </Button>
          </form>
        ) : null}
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
