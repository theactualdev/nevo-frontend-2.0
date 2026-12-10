"use client";

import Link from "next/link";
import { useState } from "react";
import { Button } from "@/components/shared";
import { authApi } from "@/lib/api/auth";
import { ApiError } from "@/lib/api/client";
import { MeField } from "./MeField";
import { ME_SIGN_IN } from "./MeWelcome";

/** Frame 00a's words for /me, verbatim (headings and the submit approved 25 Nov). */
export const ME_FORGOT_COPY = {
  back: "Back",
  heading: "Reset your password",
  sub: "Enter the email you signed up with and we will send you a link to set a new password.",
  send: "Send the link",
  backToSignIn: "Back to sign in",
  sentHeading: "Check your email",
  sent: (email: string) => `If that email has a Nevo account, we have sent a link to ${email}.`,
  /** The frame's second sentence, its minutes the server's (Lydia's M18, 8 Dec). */
  lifetime: (minutes: number) => `It works for ${minutes} minutes.`,
  failed: "We could not send that just now. Try again in a moment.",
  retry: "Try again",
} as const;

/**
 * THE LINK'S LIFETIME (M18, ME-K10). Frame 00a's sentence goes on "It works
 * for 30 minutes.", but the server's link lasts 60. Lydia, 8 Dec (her §27):
 * "It works for [n] minutes", filled from the server, so it stays true if
 * the time changes. So the minutes are the receipt's `expiresInMinutes`.
 * When it is absent, or not a whole number of minutes above nought, the sent
 * screen stops after its first sentence. There is no default: a number of
 * our own would be the untrue line this was ruled to avoid. The contract
 * pins the minutes at 60 (`const: 60` at e820f78), so a single minute cannot
 * come; if it ever can, its line is Lydia's to write.
 */
function linkLifetime(minutes: unknown): string | null {
  return typeof minutes === "number" && Number.isInteger(minutes) && minutes > 0
    ? ME_FORGOT_COPY.lifetime(minutes)
    : null;
}

type Screen = "request" | "sent" | "error";

/**
 * 00a FORGOT PASSWORD ON /ME (`Individual Learner/00a Forgot Password`,
 * `Nevo Forgot Password Frame`): request, sent, error. A back chevron in the
 * top corner rather than the wordmark, and a column centred on cream.
 *
 *  - The server answers every address the same way, so "sent" never says
 *    whether one has an account - the frame's own "If that email has...".
 *  - A refusal of the address itself (422) marks the field and says nothing,
 *    as every /me door does until field lines are written (ME-C1); anything
 *    else - the mailer down (503), the network - is the frame's error.
 *  - The link it sends opens `/reset-password`, which sends a /me learner
 *    on to /me's sign-in once the new password is set (the answer's
 *    `accountType`, ME-K19).
 */
export function MeForgotPassword() {
  const [email, setEmail] = useState("");
  const [invalid, setInvalid] = useState(false);
  const [screen, setScreen] = useState<Screen>("request");
  const [sending, setSending] = useState(false);
  const [minutes, setMinutes] = useState<number | undefined>(undefined);

  const send = async () => {
    const address = email.trim();
    if (!address) {
      setInvalid(true);
      setScreen("request");
      return;
    }
    if (sending) return;
    setSending(true);
    try {
      const receipt = await authApi.requestPasswordReset(address);
      setMinutes(receipt?.expiresInMinutes);
      setScreen("sent");
    } catch (cause) {
      if (cause instanceof ApiError && cause.status === 422) {
        setInvalid(true);
        setScreen("request");
      } else {
        setScreen("error");
      }
    } finally {
      setSending(false);
    }
  };

  const lifetime = linkLifetime(minutes);

  return (
    <div className="flex min-h-[100dvh] flex-col">
      {/* The frame draws 64; Lydia's §24 makes every bar one height, 60, so nothing jumps between screens. */}
      <div className="flex h-15 flex-none items-center px-4">
        <Link
          href={ME_SIGN_IN}
          aria-label={ME_FORGOT_COPY.back}
          className="flex size-11 items-center justify-center rounded-[10px] text-nevo-near-black"
        >
          <svg aria-hidden="true" width="24" height="24" viewBox="0 0 24 24" fill="none">
            <path
              d="M15 5l-7 7 7 7"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </svg>
        </Link>
      </div>
      <main className="flex flex-1 items-center justify-center px-8 pb-16 md:px-16 xl:px-20">
        <div className="mx-auto flex w-full max-w-[820px] flex-col items-center text-center">
          {screen === "request" ? (
            <form
              noValidate
              onSubmit={(e) => {
                e.preventDefault();
                void send();
              }}
              className="flex w-full flex-col items-center"
            >
              <h1 className="text-[23px] leading-[normal] font-semibold tracking-[-0.012em] text-nevo-near-black md:text-[28px] xl:text-[30px]">
                {ME_FORGOT_COPY.heading}
              </h1>
              <Sub>{ME_FORGOT_COPY.sub}</Sub>
              <MeField
                label="Email"
                name="email"
                type="email"
                autoComplete="email"
                inputMode="email"
                value={email}
                invalid={invalid}
                onChange={(e) => {
                  setEmail(e.target.value);
                  setInvalid(false);
                }}
                className="mt-6"
              />
              <Button
                type="submit"
                disabled={sending}
                className="mt-8 w-full max-w-[420px] text-base"
              >
                {ME_FORGOT_COPY.send}
              </Button>
              <BackToSignIn />
            </form>
          ) : screen === "sent" ? (
            <>
              <span
                aria-hidden="true"
                className="flex size-[72px] flex-none items-center justify-center rounded-full bg-nevo-navy md:size-[88px]"
              >
                <svg viewBox="0 0 24 24" fill="none" className="size-9 md:size-11">
                  <path
                    d="M5 12.5l4.2 4.2L19 7"
                    stroke="currentColor"
                    strokeWidth="2.6"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    className="text-nevo-cream"
                  />
                </svg>
              </span>
              <h1 className="mt-[26px] text-[23px] leading-[normal] font-semibold tracking-[-0.012em] text-nevo-near-black md:text-[28px] xl:text-[30px]">
                {ME_FORGOT_COPY.sentHeading}
              </h1>
              <Sub>
                {ME_FORGOT_COPY.sent(email.trim())}
                {lifetime ? ` ${lifetime}` : null}
              </Sub>
              <Button asChild className="mt-8 w-full max-w-[420px] text-base">
                <Link href={ME_SIGN_IN}>{ME_FORGOT_COPY.backToSignIn}</Link>
              </Button>
            </>
          ) : (
            <>
              <span
                aria-hidden="true"
                className="flex size-[72px] flex-none items-center justify-center rounded-full bg-nevo-violet/20 md:size-[88px]"
              >
                <svg
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2.2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  className="size-9 text-nevo-navy md:size-11"
                >
                  <path d="M3 12a9 9 0 1 0 2.6-6.4" />
                  <path d="M3 4v4h4" />
                </svg>
              </span>
              <p
                role="alert"
                className="mt-[26px] max-w-[300px] text-base leading-[1.55] text-pretty text-nevo-near-black/70 md:max-w-[440px] md:text-lg"
              >
                {ME_FORGOT_COPY.failed}
              </p>
              <Button
                type="button"
                disabled={sending}
                onClick={() => void send()}
                className="mt-8 w-full max-w-[420px] text-base"
              >
                {ME_FORGOT_COPY.retry}
              </Button>
              <BackToSignIn />
            </>
          )}
        </div>
      </main>
    </div>
  );
}

function Sub({ children }: { children: React.ReactNode }) {
  return (
    <p className="mt-4 max-w-[300px] text-base leading-[1.55] [overflow-wrap:anywhere] text-pretty text-nevo-near-black/70 md:max-w-[440px] md:text-lg">
      {children}
    </p>
  );
}

function BackToSignIn() {
  return (
    <Button
      asChild
      variant="ghost"
      className="mt-2 h-12 w-full max-w-[420px] text-base font-medium"
    >
      <Link href={ME_SIGN_IN}>{ME_FORGOT_COPY.backToSignIn}</Link>
    </Button>
  );
}
