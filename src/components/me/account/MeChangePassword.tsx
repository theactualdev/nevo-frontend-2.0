"use client";

import { useRef, useState, type FormEvent } from "react";
import { Check } from "lucide-react";
import { Button } from "@/components/shared";
import { SIGN_IN_OURS_COPY } from "@/components/student/Auth/signInMoments";
import { authApi } from "@/lib/api/auth";
import { ApiError, apiErrorCode } from "@/lib/api/client";
import { MeField } from "./MeField";
import { ME_PASSWORD_MIN, ME_SIGN_UP_COPY } from "./MeSignUp";

/** The Change Password frame's words, all of them. */
export const ME_CHANGE_PASSWORD_COPY = {
  heading: "Change your password",
  current: "Current password",
  next: "New password",
  show: "Show password",
  hide: "Hide password",
  save: "Save",
  wrongCurrent: "That current password is not right. Check it and try again.",
  updated: "Your password is updated",
  updatedLine: "You'll use the new one next time you sign in.",
} as const;

/** `PasswordChangeRequest`'s limit on both fields, the contract's. */
const PASSWORD_MAX = 1024;

type Problem = "wrong-current" | "new-short" | "ours";

/**
 * Whether a 422 refused the current password: the server's list of errors
 * (`validation_exception_handler`) names each field by the last part of its
 * `location`.
 */
function refusesCurrent(detail: unknown): boolean {
  const inner =
    detail && typeof detail === "object" ? (detail as { detail?: unknown }).detail : null;
  const errors =
    inner && typeof inner === "object" ? (inner as { errors?: unknown }).errors : null;
  return (
    Array.isArray(errors) &&
    errors.some((e) => {
      const loc = (e as { location?: unknown } | null)?.location;
      return Array.isArray(loc) && loc[loc.length - 1] === "currentPassword";
    })
  );
}

/** Under a field, as the frame draws its one line: a line, never a panel. */
const LINE =
  "mt-2.5 w-full max-w-[420px] px-0.5 text-left text-sm leading-[1.5] text-nevo-violet-text";

/**
 * CHANGE PASSWORD ON /ME (`Nevo Change Password Frame`, reached from the
 * Account section of Profile & Settings). `POST /auth/password/change`
 * answers a /me account since e820f78 (ME-K1).
 *
 * One screen, both fields, one Save. The show control sits inside the new
 * password's field and reveals that one only: it is the field being set, and
 * the control is what spares typing it twice. The fields are the sign-in's
 * (`MeField`). Profile's shell stays round it at every width, the rail from
 * the tablet up and the Back control alone on a phone (`meNav`), which leads
 * up to Profile.
 *
 * What it says:
 *  - A wrong current password is named under that field (401
 *    `current_password_incorrect`): the learner is signed in, so naming it
 *    gives nothing away. So is a 422 that refuses the current password: once
 *    the new one is checked here, that is one under 8 characters, and no
 *    password is that short (register, reset and change all take 8 at
 *    least). A 422 about anything else is not the current password's to
 *    carry, and is said as a failure on our side.
 *  - Two states the frame does not draw take words approved for the same
 *    thing elsewhere (raised with the Hub, 10 Dec): a new password under 8
 *    characters, sign-up's "Use at least 8 characters."; a save that fails
 *    on our side or on the way, the doors' "Something went wrong on our
 *    side. Try again."
 *  - An empty field is marked and says nothing, as on sign-in (ME-C1).
 *  - A 401 that ends the session is the app's to handle (`client.ts`), so
 *    nothing is said here.
 *  - Updated, it stays, as drawn: the way out is the shell's.
 *
 * `endOtherSessions` is not sent, so the server's own default holds. The
 * frame makes no promise about other devices either way.
 */
export function MeChangePassword() {
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [showing, setShowing] = useState(false);
  const [empty, setEmpty] = useState<{ current: boolean; next: boolean }>({
    current: false,
    next: false,
  });
  const [problem, setProblem] = useState<Problem | null>(null);
  const [updated, setUpdated] = useState(false);
  const saving = useRef(false);
  const currentInput = useRef<HTMLInputElement>(null);

  const save = async (e: FormEvent) => {
    e.preventDefault();
    if (saving.current) return;
    const blank = { current: current === "", next: next === "" };
    setEmpty(blank);
    if (blank.current || blank.next) {
      setProblem(null);
      return;
    }
    if (next.length < ME_PASSWORD_MIN) {
      setProblem("new-short");
      return;
    }
    setProblem(null);
    saving.current = true;
    try {
      await authApi.changePassword({ currentPassword: current, newPassword: next });
      setUpdated(true);
    } catch (err) {
      if (
        err instanceof ApiError &&
        (apiErrorCode(err.detail) === "current_password_incorrect" ||
          (err.status === 422 && refusesCurrent(err.detail)))
      ) {
        setProblem("wrong-current");
        currentInput.current?.focus();
      } else if (!(err instanceof ApiError && err.status === 401)) {
        setProblem("ours");
      }
    } finally {
      saving.current = false;
    }
  };

  if (updated) {
    return (
      <div
        role="status"
        className="flex flex-1 flex-col items-center justify-center px-9 pb-14 text-center md:px-14 xl:px-16 xl:pb-16"
      >
        <span className="flex size-16 flex-none items-center justify-center rounded-full bg-nevo-navy motion-safe:animate-nevo-scale-in md:size-[72px]">
          <Check aria-hidden className="size-[34px] text-nevo-cream" strokeWidth={2.4} />
        </span>
        <h1 className="mt-[26px] text-[23px] font-semibold tracking-[-0.014em] text-nevo-near-black md:text-[27px] xl:text-[29px]">
          {ME_CHANGE_PASSWORD_COPY.updated}
        </h1>
        <p className="mt-[11px] max-w-[400px] text-base leading-[1.55] text-nevo-near-black/70 md:text-[17px] xl:text-lg">
          {ME_CHANGE_PASSWORD_COPY.updatedLine}
        </p>
      </div>
    );
  }

  return (
    // A phone holds the form near the top, under Back; wider screens centre
    // it, because a three-field form is not a list that fills its column.
    <div className="flex flex-1 items-start justify-center px-8 pt-7 pb-14 md:items-center md:px-14 md:pt-0 xl:px-16 xl:pb-16">
      <form
        noValidate
        onSubmit={(e) => void save(e)}
        className="flex w-full max-w-[420px] flex-col items-stretch text-left"
      >
        <h1 className="mb-[26px] text-[25px] font-semibold tracking-[-0.014em] text-nevo-near-black md:mb-[30px] md:text-[30px] xl:text-[32px]">
          {ME_CHANGE_PASSWORD_COPY.heading}
        </h1>

        <MeField
          ref={currentInput}
          label={ME_CHANGE_PASSWORD_COPY.current}
          name="currentPassword"
          type="password"
          autoComplete="current-password"
          maxLength={PASSWORD_MAX}
          value={current}
          invalid={empty.current || problem === "wrong-current"}
          onChange={(e) => {
            setCurrent(e.target.value);
            setEmpty((was) => ({ ...was, current: false }));
            if (problem === "wrong-current" || problem === "ours") setProblem(null);
          }}
        />
        {problem === "wrong-current" ? (
          <p role="alert" className={LINE}>
            {ME_CHANGE_PASSWORD_COPY.wrongCurrent}
          </p>
        ) : null}

        <MeField
          label={ME_CHANGE_PASSWORD_COPY.next}
          name="newPassword"
          type={showing ? "text" : "password"}
          autoComplete="new-password"
          maxLength={PASSWORD_MAX}
          value={next}
          invalid={empty.next || problem === "new-short"}
          onChange={(e) => {
            setNext(e.target.value);
            setEmpty((was) => ({ ...was, next: false }));
            if (problem === "new-short" || problem === "ours") setProblem(null);
          }}
          end={
            <button
              type="button"
              onClick={() => setShowing((on) => !on)}
              className="h-11 flex-none cursor-pointer rounded-[10px] px-3 text-sm font-medium whitespace-nowrap text-nevo-violet-text transition-[scale,filter] duration-150 ease-out hover:brightness-[0.985] active:scale-[0.99] motion-reduce:transition-none"
            >
              {showing ? ME_CHANGE_PASSWORD_COPY.hide : ME_CHANGE_PASSWORD_COPY.show}
            </button>
          }
          className="mt-3.5"
        />
        {problem === "new-short" ? (
          <p role="alert" className={LINE}>
            {ME_SIGN_UP_COPY.passwordShort}
          </p>
        ) : null}
        {problem === "ours" ? (
          <p role="alert" className={LINE}>
            {SIGN_IN_OURS_COPY}
          </p>
        ) : null}

        <Button type="submit" className="mt-[34px] w-full text-base">
          {ME_CHANGE_PASSWORD_COPY.save}
        </Button>
      </form>
    </div>
  );
}
