import { ME_SIGN_UP_OPEN } from "@/components/me/account/MeWelcome";
import { Wordmark } from "@/components/shared/BrandMarks";
import { ME_SIGN_UP } from "@/lib/api/me/doors";
import { cn } from "@/lib/utils";
import { MeSupportAddress } from "@/components/me/app/MeSupportAddress";
import { ME_SUPPORT } from "@/lib/api/me/support";
import { type PauseWayBack, WAY_BACK } from "./AccountOnPauseScreen";

/** 28d's `ctaStyle`: 24px down, a pixel under the body - 15, then 17. */
const SOMEONE_ELSE = cn(WAY_BACK, "mt-6 text-[15px] sm:text-[17px]");

/** 28d's child version, verbatim, and the one line product added (7 Oct). */
export const ACCOUNT_CLOSED_COPY = {
  heading: "Your account is closed",
  line: "This account is closed, so there's nothing more to do here.",
  ask: "If you're not sure why, ask your teacher or someone at your school.",
  someoneElse: "Someone else using this device?",
} as const;

/**
 * 28d on /me (`Individual Learner/28d Account Closed`): the heading and the
 * first line are the school's, and its two other lines were ruled on 25 Nov.
 * There is no teacher or school, so the question routes to us; the device is
 * the learner's own, so the way out is a new account, which D209 makes a real
 * control so the screen is not a dead end.
 *
 * BOTH HELD, so for now 28d on /me is its heading and first line, and
 * nothing is drawn for either:
 *  - the question, "If you want this account back, get in touch and we will
 *    look into it.", until Lydia names where it goes (her item 31). "We will
 *    look into it" says someone will act, which has to be confirmed first. It
 *    is a null slot, so one edit turns it on;
 *  - the way out, until a sign-up can finish. It leads to /me/signup, so it
 *    is drawn by Admin's `ME_SIGN_UP_OPEN`, the switch for Welcome's and
 *    Sign-in's "Create an account": all three come on together, in the change
 *    that ships sign-up and the code screen (Hub, 7 Dec). The /me sign-in
 *    door draws 28d on the server, so MeWelcome must not become a
 *    "use client" module, or the switch would read as on there
 *    (AccountClosedScreen.signUpOpen checks).
 */
export const ME_ACCOUNT_CLOSED_COPY: { ask: string | null; newAccount: string } = {
  // While somebody reads support@nevolearning.com (Lydia, 8 Dec, §21): the
  // one switch for all five get-in-touch lines (`ME_SUPPORT`), with the
  // address after it.
  ask: ME_SUPPORT
    ? "If you want this account back, get in touch and we will look into it."
    : null,
  newAccount: "Create a new account",
};

/** 28d's text column on /me: 300, then 480, then 560. */
const ME_COLUMN = "max-w-[300px] sm:max-w-[480px] lg:max-w-[560px]";

/**
 * 28d's way out on /me: a navy button, 48 high on a phone and 52 above, its
 * label a pixel under the body. A plain anchor, a full page load: the closure
 * is sticky for the page it landed on (`accountPause.ts`).
 */
const ME_NEW_ACCOUNT =
  "mt-[26px] inline-flex h-12 shrink-0 cursor-pointer items-center justify-center rounded-[10px] bg-nevo-navy px-6 text-[15px] font-medium text-nevo-cream transition-[filter] hover:brightness-108 sm:h-[52px] sm:text-[17px]";

/**
 * Where 28d leads.
 *
 * On the school's route, `toPicker` is where "Someone else using this
 * device?" goes: the picker, in the pause screen's two shapes. A full page
 * load where the closure landed mid-session (it is sticky for the page,
 * `accountPause.ts`); `onBack` at the PIN unlock, which only has to put its
 * picker back. Required there, because every surface that shows 28d is on a
 * device the next child may need.
 *
 * On /me the device is the learner's own, and its way out is a new account,
 * drawn once sign-up is open (`ME_SIGN_UP_OPEN`).
 */
type ClosedWayOut = { route?: "school"; toPicker: PauseWayBack } | { route: "me" };

/**
 * 28d Account Closed (D116), the child's version.
 *
 * "Closed, not paused. A child removed from the roster (or who has changed
 * schools) reaches this instead of a sign-in." Round 5 drew this state as the
 * pause screen with one word changed - "Your Nevo account is closed." under
 * the brand mark, with "Back to sign in" - because no frame drew it. 28d does
 * now, and differs on everything that matters:
 *
 *  - TERMINAL FOR THIS CHILD. "No sign-in route, because offering a way back
 *    in would be cruel." So there is no "Back to sign in", here or on any
 *    surface that shows it - including the sign-in doors, where the pause
 *    screen keeps D52's.
 *  - BUT NOT FOR THE DEVICE (product, 7 Oct). A screen with no control held a
 *    shared tablet until the app was reopened, so it carries one line, "Someone
 *    else using this device?", which takes the NEXT child to the picker. It
 *    says nothing about the closed child's own access and is not a way back in
 *    for them. 28d draws it since 13 Oct, as the pause screen's underlined
 *    violet line at its own sizes.
 *  - "A QUIET STATIC RING, NOT THE BREATHING DOT (this is settled, not
 *    waiting)", and not the brand mark the pause screen used to carry.
 *  - "Gives no reason, names no decision, attaches no blame in any direction,
 *    and reads the same either way. Never says removed, deactivated, erased,
 *    deleted or terminated."
 *
 * The wordmark sits top left at the frame's three sizes; the content fades up
 * as the frame's does. On /me it is the Individual Learner 28d, below.
 */
export function AccountClosedView(props: { className?: string } & ClosedWayOut) {
  const { className } = props;
  if (props.route === "me") return <MeAccountClosedView className={className} />;
  const { toPicker } = props;
  return (
    <div
      className={cn(
        "relative flex min-h-[100dvh] w-full flex-col items-center justify-center bg-nevo-cream px-10 text-center text-nevo-near-black sm:px-16 lg:px-20",
        className,
      )}
    >
      <Wordmark
        size="corner"
        className="absolute top-[34px] left-7 sm:top-10 sm:left-10 lg:top-11 lg:left-12"
      />
      <div className="flex flex-col items-center motion-safe:animate-in motion-safe:fade-in-0 motion-safe:slide-in-from-bottom-[6px] motion-safe:duration-500">
        <span
          aria-hidden="true"
          className="mb-[30px] block size-[60px] shrink-0 rounded-full border-2 border-nevo-violet/50 sm:mb-[34px] sm:size-[72px] lg:size-[76px]"
        />
        <h1 className="max-w-[300px] text-[23px] leading-[1.2] font-semibold tracking-[-0.015em] sm:max-w-[440px] sm:text-[28px] lg:max-w-[460px] lg:text-[30px]">
          {ACCOUNT_CLOSED_COPY.heading}
        </h1>
        <p className="mt-4 max-w-[300px] text-base leading-[1.6] text-nevo-near-black/70 sm:max-w-[440px] sm:text-lg lg:max-w-[460px]">
          {ACCOUNT_CLOSED_COPY.line}
        </p>
        <p className="mt-2.5 max-w-[300px] text-base leading-[1.6] text-nevo-near-black/70 sm:max-w-[440px] sm:text-lg lg:max-w-[460px]">
          {ACCOUNT_CLOSED_COPY.ask}
        </p>
        {"href" in toPicker ? (
          <a href={toPicker.href} className={SOMEONE_ELSE}>
            {ACCOUNT_CLOSED_COPY.someoneElse}
          </a>
        ) : (
          <button
            type="button"
            onClick={toPicker.onBack}
            className={SOMEONE_ELSE}
          >
            {ACCOUNT_CLOSED_COPY.someoneElse}
          </button>
        )}
      </div>
    </div>
  );
}

/**
 * 28d on /me, at the frame's three sizes: 32 to the sides on a phone, and
 * its column 300, 480 and 560. The ring, the wordmark and the heading are
 * the school's own.
 */
function MeAccountClosedView({ className }: { className?: string }) {
  return (
    <div
      className={cn(
        "relative flex min-h-[100dvh] w-full flex-col items-center justify-center bg-nevo-cream px-8 text-center text-nevo-near-black sm:px-16 lg:px-20",
        className,
      )}
    >
      <Wordmark
        size="corner"
        className="absolute top-[34px] left-7 sm:top-10 sm:left-10 lg:top-11 lg:left-12"
      />
      <div className="flex flex-col items-center motion-safe:animate-in motion-safe:fade-in-0 motion-safe:slide-in-from-bottom-[6px] motion-safe:duration-500">
        <span
          aria-hidden="true"
          className="mb-[30px] block size-[60px] shrink-0 rounded-full border-2 border-nevo-violet/50 sm:mb-[34px] sm:size-[72px] lg:size-[76px]"
        />
        <h1
          className={cn(
            "text-[23px] leading-[1.2] font-semibold tracking-[-0.015em] sm:text-[28px] lg:text-[30px]",
            ME_COLUMN,
          )}
        >
          {ACCOUNT_CLOSED_COPY.heading}
        </h1>
        <p className={cn("mt-4 text-base leading-[1.6] text-nevo-near-black/70 sm:text-lg", ME_COLUMN)}>
          {ACCOUNT_CLOSED_COPY.line}
        </p>
        {ME_ACCOUNT_CLOSED_COPY.ask && (
          <p
            className={cn(
              "mt-3.5 text-[15px] leading-[1.6] text-nevo-near-black/70 sm:text-[17px]",
              ME_COLUMN,
            )}
          >
            {ME_ACCOUNT_CLOSED_COPY.ask}
          </p>
        )}
        {ME_ACCOUNT_CLOSED_COPY.ask ? (
          <MeSupportAddress className="mt-1.5 text-[15px] sm:text-[17px]" />
        ) : null}
        {ME_SIGN_UP_OPEN ? (
          <a href={ME_SIGN_UP} className={ME_NEW_ACCOUNT}>
            {ME_ACCOUNT_CLOSED_COPY.newAccount}
          </a>
        ) : null}
      </div>
    </div>
  );
}

export function AccountClosedScreen(props: ClosedWayOut) {
  return (
    <main className="w-full">
      <AccountClosedView {...props} />
    </main>
  );
}
