import type { Metadata } from "next";
import { MeSignIn } from "@/components/me/account/MeSignIn";
import { meNext } from "@/components/me/account/meNext";
import { AccountClosedScreen } from "@/components/student/Auth/AccountClosedScreen";
import { AccountOnPauseScreen } from "@/components/student/Auth/AccountOnPauseScreen";
import { SessionEndScreen } from "@/components/student/Auth/SessionEndScreen";
import { ME_SIGN_IN } from "@/lib/api/me/doors";
import { sessionEndReason } from "@/lib/auth/sessionEndReason";

type Params = Promise<{ next?: string | string[]; reason?: string | string[] }>;

/** The reason an ending carried here, if one did. */
function endedFor(reason: string | string[] | undefined) {
  const code = Array.isArray(reason) ? reason[0] : reason;
  return code ? sessionEndReason(code) : null;
}

/** The tab says what the screen says. Frame 00's heading when it is the form. */
export async function generateMetadata({
  searchParams,
}: {
  searchParams: Params;
}): Promise<Metadata> {
  const ended = endedFor((await searchParams).reason);
  const title =
    ended === null
      ? "Sign in"
      : ended === "paused"
        ? "Account on pause"
        : ended === "closed"
          ? "Account closed"
          : ended === "expired"
            ? "Session expired"
            : "Session ended";
  return { title: `${title} - Nevo` };
}

/**
 * /me/sign-in: 00 Sign-in, with D128 in place.
 *
 * AND WHERE A /me SESSION THAT ENDED LANDS (item 9). `meSessionEndedDoor`
 * sends it here with the server's reason as `?reason=`, and the page the
 * learner was on as `?next=`: the redirect is a full page load and the
 * session is already cleared, so the URL is all that is left to read. Each
 * reason is board 28's screen for it in /me's words, as the school's door
 * draws the child's (`/auth/session-expired`), and `sessionEndReason` decides
 * which, so an unknown code under-claims here as it does there:
 *
 *  - ended (expired, revoked, signed in elsewhere): 28a or board 28's screen,
 *    whose way on is the form, carrying the page back;
 *  - paused: the pause screen, whose way back is the form. It offers no
 *    retry: retrying is the one thing that cannot work;
 *  - closed: 28d, terminal, its way out a new account.
 *
 * A pause or a closure on a signed-in /me page is shown where the learner is
 * (28b, the layout's host); these are what is left when nothing could.
 */
export default async function MeSignInPage({ searchParams }: { searchParams: Params }) {
  const { next: raw, reason } = await searchParams;
  const next = meNext(raw);
  const ended = endedFor(reason);

  if (ended === "closed") return <AccountClosedScreen route="me" />;
  if (ended === "paused") {
    return <AccountOnPauseScreen route="me" back={{ href: ME_SIGN_IN }} />;
  }
  if (ended) {
    return (
      <main className="w-full">
        <SessionEndScreen variant={ended} next={next} route="me" />
      </main>
    );
  }
  return <MeSignIn next={next} />;
}
