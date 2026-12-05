import Link from "next/link";
import { Wordmark } from "@/components/shared/BrandMarks";
import { WrongDoorScreen } from "@/components/student/Auth/WrongDoorScreen";

/**
 * D128 on /me, frame `Individual Learner/Nevo Wrong Door Frame` state
 * `parent` - which on this route is a SCHOOL learner at the individual door.
 * Verbatim.
 */
export const ME_WRONG_DOOR_SCHOOL_COPY = {
  heading: "Looking for your school?",
  line: "If your school uses Nevo, you sign in through your school rather than here.",
  go: "Go to the school sign-in",
  back: "Back to sign in",
} as const;

/** The school's own learner door. */
export const SCHOOL_SIGN_IN_HREF = "/auth/login";

const PRIMARY =
  "inline-flex h-[52px] w-full cursor-pointer items-center justify-center rounded-[10px] bg-nevo-navy text-base font-semibold text-nevo-cream transition-[filter] hover:brightness-108 sm:h-[54px]";
const SECONDARY =
  "h-[46px] w-full cursor-pointer bg-transparent text-[15px] font-medium text-nevo-near-black/60 transition-colors hover:text-nevo-navy";

/**
 * D128 IN PLACE ON /ME's SIGN-IN, after a sign-in the server accepted and
 * the door then ended (plan, section B row 5):
 *
 *  - `school`: a school learner. "A school learner at the individual door is
 *    sent to the door that is theirs."
 *  - `unrecognised`: any other account. "Says nothing about whether it exists
 *    and offers no other door, because we do not know which one is." The
 *    frame's words and layout are the school route's own, so it is that
 *    screen (`WrongDoorScreen`).
 *
 * The `school` state is the school route's screen with the /me frame's words
 * and door: same frame, same measures - mirrored here because that screen is
 * the student lane's and draws only its own parent state.
 */
export function MeWrongDoor({
  kind,
  onBack,
}: {
  kind: "school" | "unrecognised";
  /** Back to /me's sign-in form. */
  onBack: () => void;
}) {
  if (kind === "unrecognised") {
    return <WrongDoorScreen kind="unrecognised" onBack={onBack} />;
  }
  const copy = ME_WRONG_DOOR_SCHOOL_COPY;
  return (
    <main className="flex min-h-dvh w-full flex-col items-center justify-center bg-nevo-cream px-8 py-14 text-center text-nevo-near-black sm:px-12">
      <Wordmark size="form" className="mb-10" />
      <span
        aria-hidden="true"
        className="flex size-16 shrink-0 items-center justify-center rounded-full bg-nevo-violet/22 sm:size-[72px]"
      >
        {/* The frame's own door glyph. */}
        <svg
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.8"
          strokeLinecap="round"
          strokeLinejoin="round"
          className="size-[44%] text-nevo-navy"
        >
          <path d="M3 21h18" />
          <path d="M6 21V5a2 2 0 0 1 2-2h8a2 2 0 0 1 2 2v16" />
          <path d="M14 12h.01" />
        </svg>
      </span>
      <h1 className="mt-6 text-[23px] leading-[1.25] font-semibold tracking-[-0.01em] sm:text-[27px]">
        {copy.heading}
      </h1>
      <p className="mt-3 max-w-[300px] text-[15.5px] leading-[1.5] text-pretty text-nevo-near-black/68 sm:max-w-[360px] sm:text-[16.5px]">
        {copy.line}
      </p>
      <div className="mt-8 flex w-full max-w-[320px] flex-col items-stretch gap-3">
        <Link href={SCHOOL_SIGN_IN_HREF} className={PRIMARY}>
          {copy.go}
        </Link>
        <button type="button" onClick={onBack} className={SECONDARY}>
          {copy.back}
        </button>
      </div>
    </main>
  );
}
