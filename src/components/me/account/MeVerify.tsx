"use client";

import { useRouter } from "next/navigation";
import { useEffect, useId, useMemo, useRef, useState } from "react";
import { Button } from "@/components/shared";
import { SIGN_IN_OURS_COPY } from "@/components/student/Auth/signInMoments";
import { useHydrated } from "@/hooks/useHydrated";
import type { LoginResponse } from "@/lib/api/auth";
import { ApiError } from "@/lib/api/client";
import { meAccountApi, storeMeSession } from "@/lib/api/me/account";
import { ME_SIGN_IN } from "@/lib/api/me/doors";
import { cn } from "@/lib/utils";
import { ME_DOOR_LINES } from "./doorLines";
import { clearHeldSignUp, heldSignUp } from "./heldSignUp";
import { MeDoorFrame, MeDoorWorking } from "./MeDoorFrame";
import { useServerPause } from "./useServerPause";

/** 52, for an under-18: the guardian wait. */
export const ME_WAITING = "/me/waiting";
/** 07 onward, for an adult: the warm-up (student lane's route). */
export const ME_ONBOARDING = "/me/onboarding";

/** The backend's code: six digits (`CODE_DIGITS`), nothing else. */
const CODE_LENGTH = 6;

/**
 * 51 EMAIL VERIFICATION (`Individual Learner/51 Email Verification`,
 * `Nevo Code Entry Frame`). Five strings, all approved; the 30 minutes is the
 * backend's `CODE_LIFETIME`. Three more lines are Lydia's (8 Dec, §10), in
 * `doorLines`:
 *
 *  - The code is DIGITS, on a numeric keypad, under six underline slots - a
 *    code, never PIN boxes (the frame's own rule). The frame's sample
 *    "4K9T2M" has letters; the server's code never does.
 *  - 400 (`verification_code_invalid`) is one message for a wrong code and a
 *    run-out one: the server does not say which.
 *  - Five wrong codes in 15 minutes and the server refuses the next until
 *    `retryAt`: nothing is sent until then, and her pause line counts down
 *    to it. With no end named there is no time to give, so nothing is said,
 *    as on sign-in.
 *  - "Send a new code" always gets a 202. Since e820f78 it carries
 *    `resendAfterSeconds`, the same for every address (ME-K9), and it is not
 *    read: Lydia's M6 (8 Dec) keeps the button with no countdown, ruled
 *    knowing the limit, and her line promises no time. Her line follows a
 *    press, and goes once Continue is pressed again.
 *  - Sent here by sign-in, for an email never proven (`fromSignIn`): her
 *    first line says why (ME-C3).
 *  - On 200: store the session with its account type, name the guardian if
 *    sign-up held one, then go where `GET /auth/me` says - a guardian needed
 *    goes to the wait (52), anyone else to the warm-up.
 *  - Nothing held (another device, a closed tab): there is no address to
 *    send a code to, so the way in is signing in, which brings them back.
 */
export function MeVerify() {
  const router = useRouter();
  const hydrated = useHydrated();
  const held = useMemo(() => (hydrated ? heldSignUp() : null), [hydrated]);
  const subId = useId();
  const input = useRef<HTMLInputElement>(null);
  const [code, setCode] = useState("");
  const [focused, setFocused] = useState(false);
  const [wrong, setWrong] = useState(false);
  const [failed, setFailed] = useState(false);
  const [working, setWorking] = useState(false);
  const [sending, setSending] = useState(false);
  /** "Send a new code" went through: the line after a press (item 6). */
  const [resent, setResent] = useState(false);
  /** The code went through but what followed did not: Continue finishes. */
  const [verified, setVerified] = useState<LoginResponse | null>(null);
  const pause = useServerPause();

  useEffect(() => {
    if (hydrated && !held) router.replace(ME_SIGN_IN);
  }, [hydrated, held, router]);

  if (!held) return <MeDoorFrame>{null}</MeDoorFrame>;
  const email = held.email;

  const finish = async (login: LoginResponse) => {
    const who = await storeMeSession(login);
    if (held.guardianContact) {
      // Any refusal is the wait's to show: it reads where consent stands
      // from the server, and asks for a guardian if nobody is named.
      await meAccountApi.inviteGuardian(held.guardianContact).catch(() => {});
    }
    clearHeldSignUp();
    router.replace(who.consent?.required ? ME_WAITING : ME_ONBOARDING);
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (pause.paused || working) return;
    if (!verified && code.length !== CODE_LENGTH) {
      input.current?.focus();
      return;
    }
    setFailed(false);
    setResent(false);
    setWorking(true);
    let login = verified;
    try {
      if (!login) {
        login = await meAccountApi.verifyEmail({ email, code });
        setVerified(login);
      }
      await finish(login);
    } catch (cause) {
      setWorking(false);
      if (pause.pauseFrom(cause)) return;
      // The code itself refused: 400 is `verification_code_invalid`, one
      // answer for wrong and run out alike.
      const status = cause instanceof ApiError ? cause.status : 0;
      if (!login && (status === 400 || status === 422)) {
        setWrong(true);
        return;
      }
      setFailed(true);
    }
  };

  const sendAgain = async () => {
    if (sending) return;
    setSending(true);
    setFailed(false);
    setResent(false);
    try {
      await meAccountApi.resendCode(email);
      // The new code replaces the old: what was typed no longer applies.
      setCode("");
      setWrong(false);
      setResent(true);
      input.current?.focus();
    } catch {
      setFailed(true);
    } finally {
      setSending(false);
    }
  };

  if (working) {
    return (
      <MeDoorFrame>
        <MeDoorWorking line="Checking your code" />
      </MeDoorFrame>
    );
  }

  // Lydia's (`doorLines`). A line set to null draws nothing.
  const { codePaused, codeResent, confirmFirst } = ME_DOOR_LINES;
  const pauseLine = pause.paused && codePaused && pause.left ? codePaused(pause.left) : null;
  const resentLine = resent ? codeResent : null;
  const firstLine = held.fromSignIn ? confirmFirst : null;

  return (
    <MeDoorFrame>
      <form noValidate onSubmit={submit} className="flex w-full flex-col items-center">
        <h1 className="mb-2.5 text-[23px] leading-[1.2] font-semibold tracking-[-0.012em] text-nevo-near-black md:text-[28px] xl:text-[30px]">
          Check your email
        </h1>
        {firstLine ? (
          <p className="mb-2 max-w-[400px] text-base leading-[1.6] text-nevo-near-black/72 md:text-[17px] xl:text-lg">
            {firstLine}
          </p>
        ) : null}
        <p
          id={subId}
          className="max-w-[400px] text-base leading-[1.6] [overflow-wrap:anywhere] text-nevo-near-black/72 md:text-[17px] xl:text-lg"
        >
          We sent a code to {email}. It works for the next 30 minutes.
        </p>

        <div className="relative mt-8 flex justify-center gap-2.5 md:gap-3.5">
          {Array.from({ length: CODE_LENGTH }, (_, i) => {
            const has = i < code.length;
            const caret = focused && !pause.paused && i === code.length;
            return (
              <span
                key={i}
                aria-hidden="true"
                className="relative flex h-12 w-[38px] items-center justify-center font-mono text-[27px] leading-none font-bold text-nevo-near-black md:h-[53px] md:w-[42px] md:text-[30px] xl:h-[58px] xl:w-[46px] xl:text-[32px]"
              >
                {code[i] ?? ""}
                <span
                  className={cn(
                    "absolute inset-x-0 bottom-0 h-0.5 rounded-full",
                    has || caret ? "bg-nevo-navy" : "bg-nevo-navy/28",
                  )}
                />
              </span>
            );
          })}
          <input
            ref={input}
            name="code"
            type="text"
            inputMode="numeric"
            autoComplete="one-time-code"
            pattern="[0-9]*"
            maxLength={CODE_LENGTH}
            aria-labelledby={subId}
            aria-invalid={wrong || undefined}
            disabled={pause.paused}
            value={code}
            onFocus={() => setFocused(true)}
            onBlur={() => setFocused(false)}
            onChange={(e) => {
              setCode(e.target.value.replace(/\D/g, "").slice(0, CODE_LENGTH));
              setWrong(false);
            }}
            className="absolute inset-0 size-full cursor-text appearance-none border-0 bg-transparent text-transparent caret-transparent opacity-0 outline-none selection:bg-transparent"
          />
        </div>

        {wrong ? (
          <p className="mt-[18px] max-w-[400px] text-[14.5px] leading-[1.55] text-nevo-violet-text">
            That code did not match. Check it and try again, or send a new one.
          </p>
        ) : null}
        {pauseLine ? (
          <p
            role="status"
            className="mt-[18px] max-w-[400px] text-[14.5px] leading-[1.55] text-nevo-violet-text"
          >
            {pauseLine}
          </p>
        ) : null}
        {resentLine ? (
          <p
            role="status"
            className="mt-[18px] max-w-[400px] text-[14.5px] leading-[1.55] text-nevo-near-black/72"
          >
            {resentLine}
          </p>
        ) : null}
        {failed ? (
          <p
            role="alert"
            className="mt-[18px] w-full max-w-[420px] rounded-[10px] bg-nevo-violet/14 px-4 py-3.5 text-left text-[14.5px] leading-[1.5] text-nevo-violet-text"
          >
            {SIGN_IN_OURS_COPY}
          </p>
        ) : null}

        <Button
          type="submit"
          disabled={pause.paused}
          className="mt-[30px] w-full max-w-[420px] text-base"
        >
          Continue
        </Button>
        <Button
          type="button"
          variant="ghost"
          disabled={sending}
          onClick={() => void sendAgain()}
          className="mt-2.5 h-11 px-4 text-[15px] font-medium"
        >
          Send a new code
        </Button>
      </form>
    </MeDoorFrame>
  );
}
