import Link from "next/link";
import { Button, NevoLockup, SettlingCharacter } from "@/components/shared";

/** /me's sign-up and sign-in doors, as proxy.ts lists them. */
export const ME_SIGN_UP = "/me/signup";
export const ME_SIGN_IN = "/me/sign-in";

/**
 * Whether anything links to sign-up. Not yet (Hub, 6 Dec): sign-up ships
 * together with the code screen (/me/verify, ME-C2), and until both are in,
 * a sign-up can't finish. With registration off, the server's 404 answers
 * after everything has been typed. With it on, the 202 lands on a missing
 * page. Either is an untrue state. So Welcome's "Create an account" and
 * Sign-in's are not drawn, and nothing stands in for them. Where they lead
 * while registration is off - nowhere, or the waitlist - is Lydia's (ME-R7).
 * This switches on in the same change that ships sign-up.
 */
export const ME_SIGN_UP_OPEN = false;

/**
 * 01 WELCOME, /ME'S FIRST OPEN (`Individual Learner/01 Welcome Screen`): two
 * doors, and what Nevo is. Every word is the frame's.
 *
 * The school's Welcome offers a code or a teacher and says only "Let's get you
 * learning", because a school has already explained Nevo. Nobody has here, so
 * the frame adds a heading and one line that do, and the doors become
 * creating an account (the primary - the reason this screen exists) and
 * signing in. "The composition, the illustration and the Level 0 treatment
 * are unchanged", so this is the school screen's composition: the lockup, the
 * settling character, the column, and its short-viewport rule.
 *
 * Frame measures: the column caps at 820 and centres; the text at 560 (580
 * from 1280); the doors at 420; the lockup 100 wide on a phone and 124 from
 * 768 (`zoom`, so its box grows with it); the illustration 280 / 360 / 330.
 *
 * A signed-in /me learner never sees this: proxy.ts sends them to /me/home.
 */
export function MeWelcome() {
  return (
    // Short viewports start at the top, as the school's Welcome measured:
    // centring pushed both doors below the fold on a 700x300 landscape phone.
    <main className="flex min-h-[100dvh] flex-col items-center justify-center px-6 py-12 text-center md:px-16 md:py-16 xl:px-20 [@media(max-height:460px)]:justify-start [@media(max-height:460px)]:py-1">
      <div className="flex w-full max-w-[820px] flex-col items-center">
        <NevoLockup
          priority
          className="md:[zoom:1.24] motion-safe:animate-in motion-safe:fade-in motion-safe:duration-300"
        />

        <div className="mt-7 w-[280px] max-w-full md:w-[360px] xl:w-[330px] [@media(max-height:460px)]:mt-2 [@media(max-height:460px)]:w-[96px]">
          <SettlingCharacter
            priority
            className="w-full motion-safe:animate-in motion-safe:fade-in motion-safe:slide-in-from-bottom-3 motion-safe:delay-150 motion-safe:duration-500"
          />
        </div>

        <div className="flex w-full flex-col items-center motion-safe:animate-in motion-safe:fade-in motion-safe:delay-300 motion-safe:duration-500">
          <h1 className="mt-8 max-w-[560px] text-[23px] leading-[1.22] font-semibold tracking-[-0.014em] text-pretty text-nevo-near-black md:text-[30px] xl:max-w-[580px] xl:text-[32px] [@media(max-height:460px)]:mt-2">
            Nevo teaches you what you are studying
          </h1>
          <p className="mt-3.5 max-w-[560px] text-[15.5px] leading-[1.6] text-pretty text-nevo-near-black/70 md:text-lg xl:max-w-[580px]">
            Upload your own material and Nevo teaches it to you, at the level
            and pace that suit how you learn.
          </p>

          <div className="mt-8 flex w-full max-w-[420px] flex-col gap-2 [@media(max-height:460px)]:mt-3">
            {ME_SIGN_UP_OPEN ? (
              <Button asChild className="w-full text-base">
                <Link href={ME_SIGN_UP}>Create an account</Link>
              </Button>
            ) : null}
            <Button
              asChild
              variant="ghost"
              className="h-[46px] w-full text-[15px] font-medium"
            >
              <Link href={ME_SIGN_IN}>Sign in</Link>
            </Button>
          </div>
        </div>
      </div>
    </main>
  );
}
