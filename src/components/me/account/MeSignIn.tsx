"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";
import { Button } from "@/components/shared";
import { AccountClosedScreen } from "@/components/student/Auth/AccountClosedScreen";
import { AccountOnPauseScreen } from "@/components/student/Auth/AccountOnPauseScreen";
import { SIGN_IN_OURS_COPY } from "@/components/student/Auth/signInMoments";
import { useHydrated } from "@/hooks/useHydrated";
import { authApi } from "@/lib/api/auth";
import { ApiError, apiErrorCode } from "@/lib/api/client";
import { meAccountApi, storeMeSession } from "@/lib/api/me/account";
import { ME_SIGN_UP, ME_SIGN_UP_OPEN, ME_VERIFY } from "@/lib/api/me/doors";
import { classifyLearnerLoginFailure } from "@/lib/auth/loginFailure";
import { USER_ROLES } from "@/lib/constants/permissions";
import { cn } from "@/lib/utils";
import { holdSignUp } from "./heldSignUp";
import { MeDoorWorking } from "./MeDoorFrame";
import { MeField } from "./MeField";
import { MeLockupDoor } from "./MeLockupDoor";
import { MeWrongDoor } from "./MeWrongDoor";
import { forgetEmail, rememberedEmail, rememberEmail } from "./rememberedEmail";
import { useServerPause } from "./useServerPause";

/** Where a /me learner lands when nothing asked for a page. */
export const ME_HOME = "/me/home";
/** 00a, on /me. */
export const ME_FORGOT_PASSWORD = "/me/forgot-password";
/** Frame 00's words for this route, verbatim. */
export const ME_SIGN_IN_COPY = {
  heading: "Sign in",
  pausedHeading: "Let's pause here",
  mismatch: "That email and password do not match. Check both and try again.",
  remember: "Remember my email",
  forget: "Forget this email",
  forgot: "Forgot password?",
  /** The second door, frame 00 redrawn on the lockup: the question, then its answer in navy. */
  noAccount: "Don't have an account?",
  signUp: "Sign up",
  working: "Taking you to your lessons…",
  /** `left` is the remaining whole minutes, rounded up, noun agreeing (`pauseLength`). */
  paused: (left: string) => `You can try your password again in ${left}.`,
} as const;

type Field = "email" | "password";
type Door = "school" | "unrecognised" | "paused" | "closed";

/**
 * 00 SIGN-IN ON /ME (`Individual Learner/00 Student Login`, `Nevo Login
 * Frame`): email and password together, one Continue. Every word is frame
 * 00's and approved. The form and its working line sit on the lockup the
 * splash leaves behind (`MeLockupDoor`, Sign in's own gap below it).
 *
 *  - No greeting before sign-in: the device cannot promise who is there.
 *  - "Remember my email" is the learner's own tick and "Forget this email"
 *    undoes it - inside the field where it fits, beneath it on a phone.
 *  - 401 `authentication_failed`: one line that never says which was wrong.
 *  - 429: frame 00's pause. The fields keep what was typed and Continue stays
 *    pressable (a rule gate, not a broken form); nothing is sent until the
 *    server's `retryAt`, and the minutes are the time left by its clock.
 *  - 403 `email_unverified`: the password was right and the address never
 *    proven, so a fresh code goes and the code screen takes over - its own
 *    approved line says where the code went, and Lydia's first line there
 *    says why (ME-C3, `doorLines`).
 *  - A sign-in the server accepted, then: the session is stored with its
 *    account type. A /me learner goes where `next` asked, or Home. Anyone
 *    else is signed out again and meets D128 here: a school learner is
 *    pointed at the school's door; any other account is told nothing.
 *  - `account_paused`: the right password for an account that is not open.
 *    The pause screen in /me's words, whose "Back to sign in" puts the form
 *    back, empty of the password. No retry: it is the one thing that cannot
 *    work (item 9).
 *  - `account_closed`: 28d in /me's words, terminal, its way out a new
 *    account (D209). No way back to this form.
 */
export function MeSignIn({ next }: { next?: string }) {
  const router = useRouter();
  const hydrated = useHydrated();
  const [forgotten, setForgotten] = useState(false);
  const stored = useMemo(
    () => (hydrated && !forgotten ? rememberedEmail() : null),
    [hydrated, forgotten],
  );
  const [typedEmail, setTypedEmail] = useState<string | null>(null);
  const [password, setPassword] = useState("");
  const [tick, setTick] = useState<boolean | null>(null);
  const [invalid, setInvalid] = useState<Set<Field>>(new Set());
  const [error, setError] = useState<"mismatch" | "ours" | null>(null);
  const [working, setWorking] = useState(false);
  const [door, setDoor] = useState<Door | null>(null);
  const pause = useServerPause();

  const email = typedEmail ?? stored ?? "";
  const ticked = tick ?? Boolean(stored);
  const showForget = Boolean(stored) && email === stored;

  const forget = () => {
    forgetEmail();
    setForgotten(true);
    setTypedEmail("");
    setTick(false);
  };

  const edit = (field: Field, value: string) => {
    if (field === "email") setTypedEmail(value);
    else setPassword(value);
    setError(null);
    setInvalid((s) => {
      if (!s.has(field)) return s;
      const nextSet = new Set(s);
      nextSet.delete(field);
      return nextSet;
    });
  };

  /** Sign out what the server just let in, and say why at this door. */
  const turnAway = async (to: Door) => {
    await authApi.logout().catch(() => {});
    setWorking(false);
    setDoor(to);
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (pause.paused || working) return;
    const address = email.trim();
    const blank = new Set<Field>();
    if (!address) blank.add("email");
    if (!password) blank.add("password");
    if (blank.size) {
      setInvalid(blank);
      return;
    }
    setError(null);
    setWorking(true);

    let signedIn = false;
    try {
      const login = await authApi.loginPassword({ email: address, password });
      signedIn = true;
      const who = await storeMeSession(login);
      if (who.accountType !== "individual" || who.role !== USER_ROLES.STUDENT) {
        await turnAway(
          who.accountType === "school" && who.role === USER_ROLES.STUDENT
            ? "school"
            : "unrecognised",
        );
        return;
      }
      if (ticked) rememberEmail(address);
      else forgetEmail();
      router.replace(next ?? ME_HOME);
    } catch (cause) {
      if (signedIn) {
        // In, but the account question failed: no half-stored session.
        await authApi.logout().catch(() => {});
        setWorking(false);
        setError("ours");
        return;
      }
      if (
        cause instanceof ApiError &&
        cause.status === 403 &&
        apiErrorCode(cause.detail) === "email_unverified"
      ) {
        try {
          await meAccountApi.resendCode(address);
          holdSignUp({ email: address, fromSignIn: true });
          router.push(ME_VERIFY);
        } catch {
          setWorking(false);
          setError("ours");
        }
        return;
      }
      setWorking(false);
      if (pause.pauseFrom(cause)) return;
      const failure = classifyLearnerLoginFailure(cause);
      if (failure === "credentials") setError("mismatch");
      else if (failure === "paused" || failure === "closed") setDoor(failure);
      else setError("ours");
    }
  };

  if (door === "paused") {
    return (
      <AccountOnPauseScreen
        route="me"
        back={{
          onBack: () => {
            setDoor(null);
            setPassword("");
          },
        }}
      />
    );
  }
  if (door === "closed") return <AccountClosedScreen route="me" />;
  if (door) {
    return (
      <MeWrongDoor
        kind={door === "school" ? "school" : "unrecognised"}
        onBack={() => {
          setDoor(null);
          setPassword("");
        }}
      />
    );
  }

  if (working) {
    return (
      <MeLockupDoor door="sign-in">
        <MeDoorWorking line={ME_SIGN_IN_COPY.working} signIn />
      </MeLockupDoor>
    );
  }

  const paused = pause.paused;
  const forgetButton = (className: string) => (
    <button
      type="button"
      onClick={forget}
      className={cn(
        "h-11 flex-none cursor-pointer rounded-[10px] px-3 text-sm font-medium whitespace-nowrap text-nevo-violet-text",
        className,
      )}
    >
      {ME_SIGN_IN_COPY.forget}
    </button>
  );

  return (
    <MeLockupDoor door="sign-in">
      <form noValidate onSubmit={submit} className="flex w-full flex-col items-center">
        <h1 className="mb-2 text-[23px] leading-[normal] font-semibold tracking-[-0.012em] text-nevo-near-black md:text-[28px] xl:text-[30px]">
          {paused ? ME_SIGN_IN_COPY.pausedHeading : ME_SIGN_IN_COPY.heading}
        </h1>
        <MeField
          label="Email"
          name="email"
          type="email"
          autoComplete="username"
          inputMode="email"
          value={email}
          readOnly={paused}
          invalid={invalid.has("email")}
          onChange={(e) => edit("email", e.target.value)}
          end={showForget && !paused ? forgetButton("hidden md:inline-flex md:items-center") : undefined}
          // On a phone the control sits beneath, so the box keeps the frame's 18 at its end.
          className={showForget && !paused ? "mt-4 pr-[18px] md:pr-2.5" : "mt-4"}
        />
        {showForget && !paused ? (
          <div className="mt-1.5 flex w-full max-w-[420px] justify-start md:hidden">
            {forgetButton("inline-flex items-center")}
          </div>
        ) : null}
        <MeField
          label="Password"
          name="password"
          type="password"
          autoComplete="current-password"
          value={password}
          readOnly={paused}
          invalid={invalid.has("password")}
          onChange={(e) => edit("password", e.target.value)}
          className="mt-4"
        />

        {paused ? (
          pause.left ? (
            <p
              role="status"
              className="mt-[22px] w-full max-w-[420px] rounded-[10px] bg-nevo-violet/14 px-[18px] py-3.5 text-center text-[15px] leading-[1.5] text-nevo-near-black/82"
            >
              {ME_SIGN_IN_COPY.paused(pause.left)}
            </p>
          ) : null
        ) : (
          <>
            {error ? (
              <p
                role="alert"
                className="mt-3.5 w-full max-w-[420px] rounded-[10px] bg-nevo-violet/14 px-4 py-3.5 text-left text-[14.5px] leading-[1.5] text-nevo-violet-text"
              >
                {error === "mismatch" ? ME_SIGN_IN_COPY.mismatch : SIGN_IN_OURS_COPY}
              </p>
            ) : null}
            <label className="mt-[18px] flex w-full max-w-[420px] cursor-pointer items-center gap-[11px] text-left">
              <span className="relative flex size-[22px] flex-none">
                <input
                  type="checkbox"
                  name="rememberEmail"
                  checked={ticked}
                  onChange={(e) => setTick(e.target.checked)}
                  className="peer size-[22px] cursor-pointer appearance-none rounded-[4px] border-[1.5px] border-nevo-navy/30 bg-nevo-cream-elevated checked:border-nevo-navy checked:bg-nevo-navy focus-visible:ring-[3px] focus-visible:ring-nevo-navy/35 focus-visible:outline-none"
                />
                <svg
                  aria-hidden="true"
                  viewBox="0 0 24 24"
                  fill="none"
                  className="pointer-events-none absolute inset-0 m-auto hidden size-[13px] peer-checked:block"
                >
                  <path
                    d="M5 12.5l4.2 4.2L19 7"
                    stroke="currentColor"
                    strokeWidth="3"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    className="text-nevo-cream"
                  />
                </svg>
              </span>
              <span className="text-[14.5px] text-nevo-near-black/75">
                {ME_SIGN_IN_COPY.remember}
              </span>
            </label>
          </>
        )}

        <Button type="submit" className="mt-6 w-full max-w-[420px] text-base">
          Continue
        </Button>
        <Button asChild variant="ghost" className="mt-2.5 h-11 px-4 text-[15px] font-medium">
          <Link href={ME_FORGOT_PASSWORD}>{ME_SIGN_IN_COPY.forgot}</Link>
        </Button>
        {/* While sign-up is open (ME_SIGN_UP_OPEN); shut, nothing in its place. */}
        {ME_SIGN_UP_OPEN ? (
          <div className="mt-5 flex justify-center">
            <Link
              href={ME_SIGN_UP}
              className="inline-flex min-h-11 cursor-pointer items-center justify-center rounded-[10px] px-4 text-[15.5px] font-medium text-nevo-near-black/70 outline-none focus-visible:ring-[3px] focus-visible:ring-nevo-navy/35"
            >
              {ME_SIGN_IN_COPY.noAccount}{" "}
              <span className="ml-1.5 font-semibold text-nevo-navy">{ME_SIGN_IN_COPY.signUp}</span>
            </Link>
          </div>
        ) : null}
      </form>
    </MeLockupDoor>
  );
}
