import { Wordmark } from "@/components/shared/BrandMarks";
import { cn } from "@/lib/utils";

/**
 * THE /ME DOOR FRAME, as `Nevo Code Entry Frame` and `Nevo Forgot Password
 * Frame` draw it: the wordmark in the top corner (15 / 18 / 19 tall - the
 * shared `corner` size), then a body that centres one column, capped at 820,
 * on cream. No letterbox on this route. Sign in and sign-up were redrawn on
 * the splash's lockup on 4 Dec and sit in `MeLockupDoor` instead.
 *
 * Frame padding: 32 on a phone, 64 from 768, 80 from 1280; the corner sits at
 * 70% of it from the top. The body has no top padding at any width, as 51's
 * and the form slot's frames draw it, so a centred column centres in what the
 * corner leaves (the Hub, 9 Dec). A `top` column starts 16 below the corner.
 *
 * `top`: the column starts at the top rather than the middle - frame 50 does
 * this on a phone once the guardian group makes the form taller than the
 * screen.
 */
export function MeDoorFrame({
  children,
  top = false,
}: {
  children: React.ReactNode;
  top?: boolean;
}) {
  return (
    <div className="flex min-h-[100dvh] flex-col">
      <header className="flex-none px-8 pt-[22px] md:px-16 md:pt-[45px] xl:px-20 xl:pt-14">
        <Wordmark size="corner" />
      </header>
      <main
        className={cn(
          "flex flex-1 justify-center px-8 pb-8 md:px-16 md:pb-16 xl:px-20 xl:pb-20",
          top ? "items-start pt-4 md:items-center md:pt-0" : "items-center",
        )}
      >
        <div className="mx-auto flex w-full max-w-[820px] flex-col items-center text-center">
          {children}
        </div>
      </main>
    </div>
  );
}

/**
 * The frames' working state: a navy ring and a present-tense line, 20 below
 * it - 22, with a 1.55 line, on sign-in's frame (`signIn`). The ring is 40
 * inside its 3px border, 46 across, as the frames render it: their HTML sets
 * no box-sizing (Hub, 8 Dec).
 */
export function MeDoorWorking({
  line,
  signIn = false,
}: {
  line: string;
  signIn?: boolean;
}) {
  return (
    <div role="status" className="flex flex-col items-center">
      <span
        aria-hidden="true"
        className="block box-content size-10 rounded-full border-[3px] border-nevo-navy/18 border-t-nevo-navy motion-safe:animate-spin motion-safe:[animation-duration:900ms]"
      />
      <p
        className={cn(
          "text-base text-nevo-near-black/70 md:text-[17px] xl:text-lg",
          signIn ? "mt-[22px] leading-[1.55]" : "mt-5",
        )}
      >
        {line}
      </p>
    </div>
  );
}
