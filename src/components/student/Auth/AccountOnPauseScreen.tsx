import { MeSupportAddress } from "@/components/me/app/MeSupportAddress";
import { Wordmark } from "@/components/shared/BrandMarks";
import { ME_SUPPORT } from "@/lib/api/me/support";
import { cn } from "@/lib/utils";
import type { LearnerRoute } from "../learnerRoute";

/**
 * Account on pause (`Account On Pause` frame).
 *
 * Shown at sign-in, in place of the normal login flow, when a child's PIN was
 * RIGHT and the account is not open. Until backend could tell those apart, this
 * child typed a correct PIN and was told "That PIN didn't match" - so they tried
 * again, and again, and then asked an adult why they had been locked out of
 * their own account. Backend now answers 401 `account_paused` once the
 * credential itself verifies.
 *
 * IT NAMES NO REASON, AND MUST NOT. Backend deliberately sends no cause, no who
 * paused it and no resume date, and we would not want them: a parent withdrawing
 * consent, a safeguarding hold and an unpaid invoice are not things to explain
 * to a child on a login screen. The frame agrees - two sentences, and the second
 * points at a person rather than a process.
 *
 * NOTHING FOR THE PAUSED CHILD TO PRESS, also from the frame. There is nothing
 * here they can do about the pause, and offering an action that cannot work
 * would be worse than offering none. The way back is a teacher.
 *
 * BUT ONE WAY BACK TO THE PICKER (design, D52; "Back to sign in" confirmed,
 * D64). The frame drew no controls at all, and on a shared classroom tablet a
 * screen with no controls locks every other child out of the device. So it
 * carries "Back to sign in" - 00a's own words for the same door - which takes
 * the NEXT child to the picker. It is not a retry and does not present itself
 * as one.
 *
 * THE PAUSE BARS, NOT THE BRAND MARK (D64, 6 Oct): "The glyph is the pause
 * bars, not the brand mark. Our mark does not appear on a screen that is
 * telling someone their access has been interrupted." 28b draws the bars in its
 * card. The `Account On Pause` frame draws its own since 8 Oct (D147,
 * 851d58f): two solid navy bars, fully rounded, side by side in the circle -
 * 15 x 54px 13px apart on a phone, 18 x 66 / 16 on a tablet, 19 x 70 / 17 on
 * a desktop. They were 28b's glyph scaled up, which drew them thinner,
 * shorter and closer. The wordmark at the top is the page's, not the glyph,
 * and stays.
 *
 * A pause that lands mid-lesson gets 28b's card over the lesson first - see
 * `AccountPauseHost` - and settles into this same screen after "Okay", so a
 * paused child meets one screen whichever way they arrive ("a shared system
 * state is drawn once and reused").
 *
 * A CLOSED ACCOUNT IS NOT THIS SCREEN ANY MORE. It was, with one word changed
 * (D53), until 28d drew its own: see `AccountClosedScreen`.
 */
export const ACCOUNT_PAUSED_HEADING = "Your Nevo account is on pause.";

/**
 * The second line, which points at a person. On /me there is no teacher:
 * 28b's card in the Individual Learner frames routes the question to us, and
 * the screen it settles into is this one, the shared state "drawn once and
 * reused", so it would say the same: "If you have questions, get in touch
 * with us."
 *
 * ON /me it resolves to support@nevolearning.com while somebody reads it
 * (Lydia, 8 Dec, §21), so it is drawn by the one switch for all five such
 * lines (`ME_SUPPORT`), with the address after it, on the card and on the
 * screen. Off, nothing is drawn in its place: no "tell us" line without a
 * route.
 */
export const ACCOUNT_PAUSED_LINE: Record<LearnerRoute, string | null> = {
  school: "If you have questions, talk to your teacher.",
  me: ME_SUPPORT ? "If you have questions, get in touch with us." : null,
};

/** 28b's pause bars, as the frame draws them. Decorative: the words say it. */
export function PauseBars({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="currentColor"
      aria-hidden="true"
      className={className}
    >
      <rect x="7" y="5" width="3.4" height="14" rx="1.4" />
      <rect x="13.6" y="5" width="3.4" height="14" rx="1.4" />
    </svg>
  );
}

/**
 * Where "Back to sign in" goes.
 *
 * `href` is a FULL page load, deliberately a plain anchor: a pause that landed
 * mid-session is sticky for the life of the page (`accountPause.ts`), and the
 * next child must not inherit it. `onBack` is for the sign-in screens, which
 * hold no pause and only need to put their picker back.
 */
export type PauseWayBack = { href: string } | { onBack: () => void };

/** One of the frame's two bars, at its three sizes. */
const PAUSE_BAR =
  "block h-[54px] w-[15px] rounded-full bg-nevo-navy sm:h-[66px] sm:w-[18px] lg:h-[70px] lg:w-[19px]";

/**
 * The account screens' one way out, as both frames draw it since 13 Oct: an
 * underlined line in the darker violet, regular weight, no fill. 28d's
 * "Someone else using this device?" takes it too, so the two look the same.
 * It was the doors' 46px navy line with a hover fill.
 *
 * 44px TO TAP, THE DRAWING UNCHANGED: the frames draw a line of text about
 * 20px tall, so it carries an invisible 44px-tall hit area centred on it, and
 * keeps the frames' own margin above it. The size and the margin are each
 * frame's, and the two frames differ, so each screen adds its own.
 */
export const WAY_BACK =
  "relative cursor-pointer text-nevo-violet-text underline underline-offset-[3px] after:absolute after:inset-x-0 after:top-1/2 after:h-11 after:-translate-y-1/2 after:content-['']";

/** `Account On Pause`: 15px, 24px down on a phone; 16px, 26 down from a tablet. */
const PAUSE_WAY_BACK = cn(
  WAY_BACK,
  "mt-6 text-[15px] sm:mt-[26px] sm:text-base",
);

export function AccountOnPauseView({
  className,
  back,
  route = "school",
}: {
  className?: string;
  back?: PauseWayBack;
  /** Whose screen this is, for its second line. A prop: the doors draw it on the server. */
  route?: LearnerRoute;
}) {
  return (
    <div
      className={cn(
        "relative flex min-h-[100dvh] flex-col items-center justify-center bg-nevo-cream px-10 text-center text-nevo-near-black motion-safe:animate-in motion-safe:fade-in-0 motion-safe:slide-in-from-bottom-[6px] motion-safe:duration-600",
        className,
      )}
    >
      <Wordmark
        size="pause"
        className="absolute top-[34px] left-1/2 -translate-x-1/2 sm:top-10"
      />

      <span
        aria-hidden="true"
        className="flex size-[132px] shrink-0 items-center justify-center gap-[13px] rounded-full bg-nevo-violet/16 sm:size-40 sm:gap-4 lg:size-[168px] lg:gap-[17px]"
      >
        <span data-pause-bar className={PAUSE_BAR} />
        <span data-pause-bar className={PAUSE_BAR} />
      </span>

      <h1 className="mt-10 text-[26px] leading-[1.25] font-semibold tracking-[-0.015em] text-nevo-navy sm:mt-11 sm:text-[32px] sm:leading-[1.22] lg:text-[34px] lg:leading-[1.2]">
        Your Nevo account
        {/* The frame breaks the phone heading after "account". */}
        <br className="sm:hidden" /> is on pause.
      </h1>
      {ACCOUNT_PAUSED_LINE[route] && (
        <p className="mt-4 max-w-[280px] text-[17px] leading-[1.6] text-pretty text-nevo-near-black/68 sm:mt-[18px] sm:max-w-[360px] sm:text-lg lg:max-w-[420px] lg:text-[19px]">
          {ACCOUNT_PAUSED_LINE[route]}
        </p>
      )}
      {route === "me" && ACCOUNT_PAUSED_LINE.me ? (
        <MeSupportAddress className="mt-2 text-[17px] sm:text-lg lg:text-[19px]" />
      ) : null}

      {back &&
        ("href" in back ? (
          <a href={back.href} className={PAUSE_WAY_BACK}>
            Back to sign in
          </a>
        ) : (
          <button
            type="button"
            onClick={back.onBack}
            className={PAUSE_WAY_BACK}
          >
            Back to sign in
          </button>
        ))}
    </div>
  );
}

export function AccountOnPauseScreen({
  back,
  route,
}: {
  back?: PauseWayBack;
  route?: LearnerRoute;
}) {
  return (
    <main className="w-full">
      <AccountOnPauseView back={back} route={route} />
    </main>
  );
}
