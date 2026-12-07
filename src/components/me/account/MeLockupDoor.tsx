import Image from "next/image";

/**
 * THE LOCKUP THE SPLASH LEAVES BEHIND (`Individual Learner/Nevo Lockup`,
 * mode "rest"; design f9c5a33, 4 Dec): the icon and the wordmark in the
 * brand's own proportions, measured off logo-combined-purple.png - the gap
 * 0.3488 of the icon's width, the wordmark 0.6353 of its height and 0.2412 of
 * it below its top. Icon 72 on a phone, 96 from 768. Both images are the
 * frame's own assets (`public/brand`), cropped from their 1080 squares as the
 * frame crops them: the icon's glyph at 452,475 and the wordmark's at 392,523.
 */
export function MeLockup() {
  return (
    <div className="flex flex-none items-start gap-[25px] md:gap-[33px]">
      <svg aria-hidden="true" viewBox="0 0 176 175" className="block size-[72px] flex-none md:size-24">
        <image href="/brand/logo-icon-purple.png" x="-452" y="-475" width="1080" height="1080" />
      </svg>
      <div className="relative mt-[17px] h-[46px] w-[143px] flex-none overflow-hidden md:mt-[23px] md:h-[61px] md:w-[189px]">
        <Image
          src="/brand/logo-wordmark-purple.png"
          alt="Nevo"
          width={610}
          height={610}
          priority
          className="absolute -top-[223px] -left-[167px] size-[460px] max-w-none md:-top-[295px] md:-left-[221px] md:size-[610px]"
        />
      </div>
    </div>
  );
}

/**
 * How far below the lockup each door's body starts, phone / 768 / 1280 /
 * 1600 (`lockGap` in each frame): sign-up's 18 / 44 / 34 / 40
 * (`Nevo Registration Frame`) and Sign in's 30 / 44 / 34 / 40
 * (`Nevo Login Frame`). The wide step sits at Tailwind's 1536.
 */
const LOCK_GAP = {
  "sign-up": "pt-[18px] md:pt-11 xl:pt-[34px] 2xl:pt-10",
  "sign-in": "pt-[30px] md:pt-11 xl:pt-[34px] 2xl:pt-10",
} as const;

/**
 * A /ME DOOR ON THE LOCKUP (`Nevo Registration Frame` and `Nevo Login Frame`,
 * redrawn 4 Dec on the splash's lockup): the lockup at the same fraction of
 * the screen as the splash draws it - 34% down on a phone, 35.5% from 768,
 * 30% from 1280 - so the screens hand off without the logo moving. Then the
 * body, `LOCK_GAP` below it, one column capped at 820 on cream. No letterbox.
 *
 * The space above the lockup gives way first when the body is taller than
 * the screen - an under-18's guardian group, a failure, the keyboard on a
 * phone - and only then does the page scroll, as the frame's fixed-height
 * composition does.
 */
export function MeLockupDoor({
  children,
  door = "sign-up",
}: {
  children: React.ReactNode;
  door?: keyof typeof LOCK_GAP;
}) {
  return (
    <div className="flex h-[100dvh] flex-col items-center overflow-y-auto">
      <div aria-hidden="true" className="h-[34dvh] min-h-0 w-full shrink md:h-[35.5dvh] xl:h-[30dvh]" />
      <MeLockup />
      <main className={`flex w-full flex-none justify-center px-8 pb-5 md:px-16 xl:px-20 ${LOCK_GAP[door]}`}>
        <div className="mx-auto flex w-full max-w-[820px] flex-col items-center text-center">
          {children}
        </div>
      </main>
    </div>
  );
}
