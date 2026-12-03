"use client";

import { useEffect, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import { ErrorScreen } from "@/components/shared/SystemScreens";
import { authApi } from "@/lib/api/auth";
import { ApiError } from "@/lib/api/client";
import { meAccountApi, type MeWhoAmI } from "@/lib/api/me/account";
import { meOnboardingPath, meSessionEndedDoor } from "@/lib/api/me/doors";
import { probeApi } from "@/lib/api/probe";
import { getSession } from "@/lib/auth/session";
import { MeAccountProvider } from "./MeAccount";
import { isMeOnboarding } from "./meNav";

/**
 * THE SIGNED-IN GATE for every /me page behind sign-in.
 *
 * It asks the server who this is (`GET /auth/me`) before anything is drawn.
 * The route guard read a cookie this browser wrote, which says what the
 * session was when it was stored, not what the account is now.
 *
 * - No session on this device: to /me's sign-in, with the way back, asking
 *   the server nothing.
 * - A school account: its session is ended. /me is not its app, and the
 *   guard should never have let it in (a cookie it did not write).
 * - A learner who has not finished onboarding: to /me's onboarding, and
 *   back here afterwards. The server refuses lessons until it is finished
 *   either way; this only saves the learner meeting that refusal mid-page.
 * - A learner waiting on a guardian is NOT stopped. The waiting screen's own
 *   words are "You can take your onboarding and look around while you wait",
 *   and what an under-18 may do without consent is the server's to refuse.
 *
 * Nothing is asked about onboarding on the onboarding pages, nor on the
 * waiting screen, which offers onboarding itself. Readiness is asked again on
 * the way from those to any other page, until it has once come back complete:
 * a finished onboarding is not undone.
 *
 * A session that has ended answers 401, and the client's door takes the
 * learner to /me's sign-in; the gate draws nothing meanwhile. Anything else
 * that fails is board 28's error. Try again keeps it on screen, its button
 * busy, until the server answers.
 */
export function MeGate({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const pathname = usePathname() ?? "";
  const exempt = isMeOnboarding(pathname) || pathname === WAITING;

  const [account, setAccount] = useState<MeWhoAmI | null>(null);
  const [ready, setReady] = useState(false);
  const [failure, setFailure] = useState<unknown>(null);
  const [retrying, setRetrying] = useState(false);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let live = true;
    const answered = () => {
      setRetrying(false);
      setFailure(null);
    };
    const failed = (error: unknown) => {
      if (!live) return;
      setRetrying(false);
      // The client's door is already taking an ended session to sign-in.
      if (error instanceof ApiError && error.status === 401) return;
      setFailure(error);
    };

    if (!getSession()) {
      router.replace(meSessionEndedDoor(null, `${pathname}${window.location.search}`));
      return;
    }
    if (!account) {
      meAccountApi.whoAmI().then((who) => {
        if (!live) return;
        if (who.accountType !== "individual") {
          const leave = () => router.replace(ME_SIGN_IN);
          authApi.logout().then(leave, leave);
          return;
        }
        answered();
        setAccount(who);
      }, failed);
    } else if (!exempt && !ready) {
      probeApi.readiness().then((readiness) => {
        if (!live) return;
        answered();
        if (readiness.complete) setReady(true);
        else router.replace(meOnboardingPath(pathname, window.location.search));
      }, failed);
    }
    return () => {
      live = false;
    };
  }, [account, exempt, ready, attempt, pathname, router]);

  if (failure !== null) {
    return (
      <ErrorScreen
        error={failure}
        retrying={retrying}
        retry={() => {
          setRetrying(true);
          setAttempt((n) => n + 1);
        }}
        onBack={() => {
          if (window.history.length > 1) router.back();
          else router.push(ME_HOME);
        }}
      />
    );
  }
  if (!account || (!exempt && !ready)) return null;
  return <MeAccountProvider value={account}>{children}</MeAccountProvider>;
}

const ME_HOME = "/me/home";
const ME_SIGN_IN = "/me/sign-in";
const WAITING = "/me/waiting";
