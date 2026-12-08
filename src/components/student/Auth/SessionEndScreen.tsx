import Image from "next/image";
import Link from "next/link";
import { Button } from "@/components/shared";
import { CombinedMark, Wordmark } from "@/components/shared/BrandMarks";
import { MeSupportAddress } from "@/components/me/app/MeSupportAddress";
import { ME_SIGN_IN } from "@/lib/api/me/doors";
import { ME_SUPPORT } from "@/lib/api/me/support";
import { withNext } from "@/lib/auth/nextPath";
import type { SessionEndReason } from "@/lib/auth/sessionEndReason";
import { cn } from "@/lib/utils";
import type { LearnerRoute } from "../learnerRoute";

/**
 * Session-end states (board 28), for a child.
 *
 * NO LONGER DEMO-ONLY. This carried a `TODO(api)` saying the auth layer would
 * route here later. It does now: #422 made the backend's reason survive the
 * redirect as `?reason=`, and the learner door reads it.
 *
 * WHY THE COPY IS HERE RATHER THAN FROM `sessionEndCopy`. That module is the
 * shared ruling on which of the five codes collapse into which screen, and
 * this file uses it for exactly that - `SessionEndReason` comes from there and
 * the mapping is not duplicated. What it does NOT take is the wording, which
 * is the staff screen's: board 28 drew the child's screens directly, and they
 * are gentler - a child is told they have been away for a while, not that
 * sessions expire after a period of inactivity for their security. These are
 * the only learner words for these states.
 *
 * THE LOGO AND THE ART ARE THE FRAMES', not stand-ins. These were lucide icons
 * on cream tiles - board 28's own caption calls its tiles "placeholder art",
 * and the screens beside it carry the real files. Per frame: the combined mark
 * above the session-expired illustration, the wordmark above the
 * concurrent-session one, and 28a's revoked screen with the wordmark at the
 * top and NO picture at all.
 *
 * THE SIGNED-IN-ELSEWHERE SCREEN SAYS WHO TO TELL (design, D51). It was a
 * note under the button, read from `sessionEndCopy`; board 28's 6 Oct redraw
 * makes it the body, under "Your session has ended.", and drops "Your
 * progress is saved" - so it is the frame's own words here now.
 *
 * `paused` is not in this union, and nor is `closed`. They are account states
 * rather than session ones and the child has their own frames for them, so the
 * door renders `AccountOnPauseScreen` or 28d's `AccountClosedScreen` instead -
 * which is the same call #422 made for staff, one level up.
 *
 * ON /me (plan, wave 2, item 9) the screens are the same and so are their
 * words, but for one: the Individual Learner board 28 tells a learner signed
 * in elsewhere to get in touch with us, since /me has no teacher. That line
 * resolves to support@nevolearning.com while somebody reads it (Lydia, 8 Dec,
 * §21), so it is drawn by the one switch for all five such lines
 * (`ME_SUPPORT`), with the address after it; off, nothing is drawn in its
 * place. Every way in is /me's sign-in. A prop rather than
 * `useLearnerRoute`, because the doors draw these on the server.
 */

type Shown = Exclude<SessionEndReason, "paused" | "closed">;

const COPY: Record<Shown, { heading: string; body: string; action: string }> =
  {
    expired: {
      heading: "You've been away for a while",
      body: "Log back in to continue",
      action: "Log back in",
    },
    // Board 28 as redrawn on 6 Oct, verbatim. "Your progress is saved" is
    // gone, and the line D51 asked for is the body now, not a note.
    replaced: {
      heading: "Your session has ended.",
      body: "If that wasn't you, tell your teacher.",
      action: "Log back in",
    },
    // Verbatim from `student/28a Session Ended - Revoked`: the ordinary screen
    // with the inactivity line deleted, because this session did not time out
    // - and its button says "Sign in", not "Log back in".
    revoked: {
      heading: "Your session has ended.",
      body: "Sign in again to continue.",
      action: "Sign in",
    },
  };

/**
 * The Individual Learner board 28's words, where they differ from the school's.
 * A null body is a line held, and nothing is drawn in its place.
 */
const ME_COPY: Record<Shown, { heading: string; body: string | null; action: string }> = {
  ...COPY,
  // Board 28's line, while somebody reads support@nevolearning.com
  // (`ME_SUPPORT`). No "tell us" line without a route.
  replaced: {
    ...COPY.replaced,
    body: ME_SUPPORT ? "If that wasn't you, get in touch with us." : null,
  },
};

/** Each learner route's own sign-in. */
const SIGN_IN: Record<LearnerRoute, string> = { school: "/auth/login", me: ME_SIGN_IN };

const ART: Record<Exclude<Shown, "revoked">, { src: string; w: number; h: number }> = {
  expired: { src: "/illustrations/session-expired.png", w: 1024, h: 1536 },
  replaced: { src: "/illustrations/concurrent-session.png", w: 1254, h: 1254 },
};

export function SessionEndScreen({
  variant,
  next,
  route = "school",
}: {
  variant: Shown;
  /**
   * Where the child was when it ended, already through `safeNextPath`. The way
   * in carries it, so the PIN they type next lands them back in their lesson.
   */
  next?: string;
  /** Whose screen this is: its words and its door. */
  route?: LearnerRoute;
}) {
  const { heading, body, action } = (route === "me" ? ME_COPY : COPY)[variant];
  const signIn = withNext(SIGN_IN[route], next);

  if (variant === "revoked") {
    return (
      <div className="relative flex min-h-[100dvh] w-full flex-col items-center justify-center bg-nevo-cream px-9 text-center text-nevo-near-black">
        <Wordmark size="revoked" className="absolute top-10 left-1/2 -translate-x-1/2" />
        <h1 className="text-2xl leading-[1.25] font-semibold tracking-[-0.015em]">
          {heading}
        </h1>
        {body && (
          <p className="mt-3.5 text-base leading-[1.55] text-nevo-near-black/68">
            {body}
          </p>
        )}
        <Button asChild className="mt-[30px] h-14 w-full max-w-[290px] text-base font-semibold">
          <Link href={signIn}>{action}</Link>
        </Button>
      </div>
    );
  }

  const art = ART[variant];
  return (
    <div className="flex min-h-[100dvh] w-full flex-col items-center justify-center bg-nevo-cream px-10 text-center text-nevo-near-black">
      {variant === "expired" ? (
        <CombinedMark className="mb-8 sm:mb-10" />
      ) : (
        <Wordmark size="compact" className="mb-7 sm:mb-9" />
      )}
      <Image
        src={art.src}
        alt=""
        width={art.w}
        height={art.h}
        sizes="220px"
        priority
        className="-my-3.5 size-[180px] object-contain sm:my-0 sm:h-[184px] sm:w-[220px]"
      />
      <h1
        className={cn(
          "mt-7 text-xl font-medium sm:mt-8 sm:text-2xl",
          variant === "replaced" && "leading-[1.3]",
        )}
      >
        {heading}
      </h1>
      {body && (
        <p className="mt-2 text-[15px] text-nevo-near-black/68 sm:mt-2.5 sm:text-base">
          {body}
        </p>
      )}
      {route === "me" && variant === "replaced" && body ? (
        <MeSupportAddress className="mt-1.5 text-[15px] sm:text-base" />
      ) : null}
      <Button asChild className="mt-8 w-full max-w-[290px] text-base sm:mt-9 sm:max-w-[340px]">
        <Link href={signIn}>{action}</Link>
      </Button>
    </div>
  );
}
