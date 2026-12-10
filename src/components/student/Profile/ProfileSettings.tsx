"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Check, ChevronRight, LogOut, MessageCircle } from "lucide-react";
import { NevoKeyboard, Switch } from "@/components/shared";
import { MaybeSample } from "@/components/shared/SampleRegion";
import { useAuth } from "@/hooks";
import { useHasSession } from "@/hooks/useHasSession";
import { useHydrated } from "@/hooks/useHydrated";
import {
  saveChosenName,
  useDisplayName,
} from "@/components/student/Shell/useDisplayName";
import { StudentAvatar } from "@/components/shared/StudentAvatar";
import { useAvatarLook } from "@/components/student/Shell/useAvatarLook";
import { PREFERRED_NAME_MAX } from "@/lib/api/users";
import { useAccessibility } from "@/context/AccessibilityContext";
import { cn } from "@/lib/utils";
import { useLearnerRoute } from "@/components/student/learnerRoute";
import { AvatarPickerSheet } from "./AvatarPickerSheet";
import { SignOutSheet } from "./SignOutSheet";

const TEXT_SIZES = [
  { id: "s", label: "S" },
  { id: "m", label: "M" },
  { id: "l", label: "L" },
  { id: "xl", label: "XL" },
] as const;

/**
 * 44px AS DRAWN (13 Oct). Design's landed note: "Profile's text-size
 * buttons, the name's Change link and the switches are all at least 44px."
 * `Nevo Profile Frame` now draws them so: each text size `min-width:44px;
 * min-height:44px; padding:0 14px`, which widens the pill to about 194px, and
 * the switches 64×44 (`Switch size="lg"`). They were drawn at 31px and 30px
 * with an invisible 44px-tall area to tap.
 */
const TEXT_SIZE_BUTTON =
  "inline-flex min-h-11 min-w-11 cursor-pointer items-center justify-center rounded-full px-3.5 text-[13px] font-medium transition-colors";

/**
 * Frame 27's column and heading, the same on both routes. Design's 820
 * column, centred (Lydia, 16 Nov, SCRUM-347): it sat left at 600, 336-496px
 * short of the right edge on a desktop.
 */
const PROFILE_COLUMN =
  "mx-auto w-full max-w-[600px] px-5 py-2 pb-8 sm:px-8 sm:py-6 md:max-w-[908px] md:p-11 xl:max-w-[924px] xl:p-[52px]";
const PROFILE_HEADING =
  "text-2xl font-semibold tracking-[-0.01em] text-nevo-near-black sm:text-[30px] md:mt-2 xl:text-[32px]";

/**
 * Profile & Settings, as the route it is drawn on has it (`useLearnerRoute`):
 * /me's for a /me learner, the school's for everyone else.
 */
export function ProfileSettings() {
  return useLearnerRoute() === "me" ? (
    <MeProfileSettings />
  ) : (
    <SchoolProfileSettings />
  );
}

/** Where a /me learner signs in again: /me's own door, never the school's. */
const ME_SIGN_IN = "/me/sign-in";

/** Their plan, frame 56: the admin lane's /me/plan. */
const ME_PLAN = "/me/plan";

/** Change password, the Change Password frame: /me's own screen for it. */
const ME_CHANGE_PASSWORD = "/me/profile/password";

/**
 * PROFILE ON /ME.
 *
 * Frame 27 on /me draws "Your learning space", Accessibility, and under
 * Account the learner's look and name, Your plan, Change password, "Tell us
 * something" and Sign out. Each row joins as its route answers a /me account
 * (ME-D10), and none is drawn disabled or reworded. Drawn:
 *
 *  - Accessibility, the school's own section: `settings/me` answers a /me
 *    account since e820f78 (ME-K1), so the three are kept on the account,
 *    and "Saved" says so once they are.
 *  - Under Account: Your plan, which opens the admin lane's /me/plan (frame
 *    56); Change password, which opens /me's own screen for it
 *    (`MeChangePassword`, the Change Password frame), its route answering a
 *    /me account since e820f78 too; and Sign out. Each is the frame's: a
 *    label and a chevron, no icon, and the frame's rule above it, Your
 *    plan's too (the Hub, 8 Dec).
 *
 * Not drawn:
 *
 *  - The look and name, and "Tell us something": `users/me` and `feedback`
 *    still answer a /me account 403 `school_account_required`
 *    (`account_scope.py`, e820f78).
 *  - "Your learning space" says Nevo adjusts the lessons, which is not true
 *    while the adapt route is closed to /me.
 */
function MeProfileSettings() {
  const { signOut } = useAuth();
  const [signOutOpen, setSignOutOpen] = useState(false);
  const { saved, flashSaved } = useSavedFlash();

  return (
    <div className={PROFILE_COLUMN}>
      <h1 className={PROFILE_HEADING}>Profile &amp; Settings</h1>

      <AccessibilitySection onKept={flashSaved} />

      <SectionHeading>Account</SectionHeading>
      <Link
        href={ME_PLAN}
        className="flex w-full cursor-pointer items-center justify-between border-t border-nevo-near-black/8 py-4"
      >
        <span className="text-[15px] text-nevo-near-black">Your plan</span>
        <ChevronRight
          className="size-5 text-nevo-near-black/40"
          strokeWidth={2}
        />
      </Link>
      <Link
        href={ME_CHANGE_PASSWORD}
        className="flex w-full cursor-pointer items-center justify-between border-t border-nevo-near-black/8 py-4"
      >
        <span className="text-[15px] text-nevo-near-black">Change password</span>
        <ChevronRight
          className="size-5 text-nevo-near-black/40"
          strokeWidth={2}
        />
      </Link>
      <button
        type="button"
        onClick={() => setSignOutOpen(true)}
        className="flex w-full cursor-pointer items-center justify-between border-t border-nevo-near-black/8 py-4 text-left"
      >
        <span className="text-[15px] text-nevo-near-black">Sign out</span>
        <ChevronRight
          className="size-5 text-nevo-near-black/40"
          strokeWidth={2}
        />
      </button>

      <SignOutSheet
        open={signOutOpen}
        onOpenChange={setSignOutOpen}
        noPin
        onSignOut={() => {
          setSignOutOpen(false);
          signOut();
          // A hard navigation, as the school's sign-out is: the route guard
          // must read the cleared cookies, which a client-side push runs
          // ahead of (#176).
          window.location.assign(ME_SIGN_IN);
        }}
      />

      <SavedNote saved={saved} />
    </div>
  );
}

/**
 * Profile & Settings (screen 27). Read-only learning preferences (observed, not
 * self-reported), accessibility controls, and account. Every change is
 * acknowledged with a quiet "Saved" pill, once it is kept.
 *
 * The accessibility controls (Reduced Motion / Text Size / High Contrast) are the
 * global, persisted preferences from `AccessibilityContext` — changing one here
 * takes effect across the whole app immediately, and is kept on the child's
 * account (SCRUM-226).
 *
 * FROM THE TABLET UP, THE COLUMN SITS LEFT, as frame 27 draws it: 44px in
 * (52 on desktop), 600px wide, the heading 8px under the top padding. It was
 * centred in whatever space the sidebar left.
 *
 * THE ACCOUNT ROWS IN THE FRAME'S ORDER: Change PIN, then "Tell us
 * something". Sign out comes last and is OURS - no frame draws it in this
 * list, and a child has to be able to sign out. Frame-lags, raised.
 */
function SchoolProfileSettings() {
  const router = useRouter();
  const { signOut, user } = useAuth();
  /*
   * A child who signs in through their school (SSO) has no PIN, so Change PIN
   * is not theirs to see and sign-out does not promise one (D9). Dormant until
   * school SSO works; the session records the door it came through.
   */
  const sso = user?.method === "sso";
  const [signOutOpen, setSignOutOpen] = useState(false);
  const [lookOpen, setLookOpen] = useState(false);
  const { look, choose: chooseLook } = useAvatarLook();

  // Editable display name (product frame: tap Change → inline input). Saved
  // against the account - see `saveChosenName`.
  const stored = useDisplayName();
  // Signed out, the name is the fixture child's ("Ada"), so the row is
  // marked - the same gate the shell's identity uses.
  const signedIn = useHasSession();
  const hydrated = useHydrated();
  const showingFixtureIdentity = hydrated && !signedIn;
  const [name, setName] = useState(stored.name);
  const [editingName, setEditingName] = useState(false);
  const [nameKbOpen, setNameKbOpen] = useState(false);
  const nameInputRef = useRef<HTMLInputElement | null>(null);
  /** The name as it was before this edit, which a refused save goes back to. */
  const nameBefore = useRef("");

  // Transient "Saved" confirmation, for every choice once it is kept.
  const { saved, flashSaved } = useSavedFlash();

  return (
    <div className={PROFILE_COLUMN}>
      <h1 className={PROFILE_HEADING}>Profile &amp; Settings</h1>

      {/* VARK retirement (round 3): the product describes what it is DOING for
          a student, never what kind of learner they are. Fixed copy only - no
          channel statements, no learning-style attribution. */}
      <SectionHeading>Your learning space</SectionHeading>
      <p className="text-[15px] leading-[1.55] text-nevo-near-black/70">
        Your learning space is set up for you. Nevo adjusts your lessons based
        on how you&apos;re doing.
      </p>

      <AccessibilitySection onKept={flashSaved} />

      {/*
        NO BREAKS SECTION (D87). The Profile frame deleted the heading, the
        "Suggest breaks automatically" toggle and its helper line on 6 Oct.
        When to offer a break is the engine's call (frontend §5b), and nothing
        had read the switch since the client's break timer went - it offered
        a child a choice that changed nothing.
      */}

      {/* Account */}
      <SectionHeading>Account</SectionHeading>
      <MaybeSample showing={showingFixtureIdentity} kind="student:identity">
      <div className="flex items-center gap-3.5 py-3">
        {/* The child's shape, never their initials (Lydia, 4 Nov). It opens
            "Choose your look" (frame 27). */}
        <button
          type="button"
          aria-label="Choose your look"
          onClick={() => setLookOpen(true)}
          className="flex size-14 shrink-0 cursor-pointer rounded-full transition-[filter] hover:brightness-110"
        >
          <StudentAvatar look={look} className="size-full" />
        </button>
        {editingName ? (
          <input
            ref={nameInputRef}
            value={name}
            onChange={(e) =>
              setName(e.target.value.slice(0, PREFERRED_NAME_MAX))
            }
            onFocus={() => setNameKbOpen(true)}
            onBlur={() => {
              setNameKbOpen(false);
              setEditingName(false);
              if (!name.trim()) {
                setName(stored.name);
                return;
              }
              if (name.trim() === nameBefore.current.trim()) return;
              // Signed out there is no account to hold it - the walkthrough's
              // choice lives in this tab, as its look does.
              if (!signedIn) {
                flashSaved();
                return;
              }
              /*
               * "Saved" only once the ACCOUNT holds it. This wrote the device
               * copy, fired a best-effort write to the deprecated settings bag
               * and said Saved in the same breath, so a refused write still
               * said Saved and the name never reached another tablet. The
               * field keeps what they typed while it goes; a refusal puts
               * the name back to what the account still has.
               */
              const before = nameBefore.current;
              void saveChosenName(name).then((ok) => {
                if (ok) flashSaved();
                else setName(before);
              });
            }}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                e.currentTarget.blur();
              }
            }}
            // A.12: the Nevo Keyboard drives entry on touch; hardware keyboard
            // still types on desktop, where the on-screen one is hidden.
            inputMode="none"
            maxLength={PREFERRED_NAME_MAX}
            autoFocus
            aria-label="Your name"
            className="h-[42px] min-w-0 flex-1 rounded-[10px] border-[1.5px] border-nevo-navy bg-nevo-cream-elevated px-3.5 text-[15px] text-nevo-near-black outline-none"
          />
        ) : (
          <>
            <span
              data-profile-name
              className="min-w-0 flex-1 truncate text-[15px] text-nevo-near-black"
            >
              {name || stored.name}
            </span>
            <button
              type="button"
              onClick={() => {
                // The local field seeds once at mount, which can predate the
                // server name arriving - so entering edit re-seeds from
                // whatever the hook now says.
                setName((n) => n || stored.name);
                nameBefore.current = name || stored.name;
                setEditingName(true);
              }}
              // 44px tall, centred in the row: the row is the disc's 56.
              className="inline-flex min-h-11 cursor-pointer items-center text-[15px] font-medium text-nevo-navy"
            >
              Change
            </button>
          </>
        )}
      </div>
      </MaybeSample>
      {!sso && (
        <button
          type="button"
          onClick={() => router.push("/student/profile/pin")}
          className="flex w-full cursor-pointer items-center justify-between border-t border-nevo-near-black/8 py-4 text-left"
        >
          <span className="text-[15px] text-nevo-near-black">Change PIN</span>
          <ChevronRight
            className="size-5 text-nevo-near-black/40"
            strokeWidth={2}
          />
        </button>
      )}
      <button
        type="button"
        onClick={() => router.push("/student/profile/feedback")}
        className="flex w-full cursor-pointer items-center justify-between border-t border-nevo-near-black/8 py-4 text-left"
      >
        <span className="flex items-center gap-2.5">
          <MessageCircle
            className="size-[18px] text-nevo-navy/70"
            strokeWidth={1.9}
          />
          <span className="text-[15px] text-nevo-near-black">
            Tell us something
          </span>
        </span>
        <ChevronRight
          className="size-5 text-nevo-near-black/40"
          strokeWidth={2}
        />
      </button>
      <button
        type="button"
        onClick={() => setSignOutOpen(true)}
        className="flex w-full cursor-pointer items-center justify-between border-t border-nevo-near-black/8 py-4 text-left"
      >
        <span className="flex items-center gap-2.5">
          <LogOut className="size-[18px] text-nevo-navy/70" strokeWidth={1.9} />
          <span className="text-[15px] text-nevo-near-black">Sign out</span>
        </span>
        <ChevronRight
          className="size-5 text-nevo-near-black/40"
          strokeWidth={2}
        />
      </button>

      <MaybeSample showing={showingFixtureIdentity} kind="student:identity">
      <AvatarPickerSheet
        open={lookOpen}
        onOpenChange={setLookOpen}
        current={look}
        onChoose={(next) => {
          setLookOpen(false);
          // "Saved" only once the account holds it. The disc changes at once
          // either way; on a failed write it quietly goes back, which is the
          // truth about what was kept.
          chooseLook(next.id).then(flashSaved, () => {});
        }}
      />
      </MaybeSample>

      <SignOutSheet
        open={signOutOpen}
        onOpenChange={setSignOutOpen}
        noPin={sso}
        onSignOut={() => {
          setSignOutOpen(false);
          signOut();
          // The sheet promises "you can come back anytime with your PIN", and
          // the PIN door is where every child goes - ALWAYS. This read the
          // legacy one-child profile key and sent a device it did not name to
          // onboarding, which cannot sign anyone in: on a shared tablet that
          // is the second-account trap. `/auth/login` handles a device that
          // remembers nobody itself (28c-2).
          const door = "/auth/login";
          // A HARD navigation, not router.push - the same race the teacher
          // console hit in #176. The route guard reads the `nevo.role` cookie
          // and a client-side push runs before the clear settles, so the guard
          // still saw a student, bounced them back into the console, and the
          // token dropped underneath them a moment later. Signing out landed
          // you where you started and then quietly logged you out.
          window.location.assign(door);
        }}
      />

      {/* Name entry on touch - the branded keyboard, focus-gated (A.12). */}
      {nameKbOpen && (
        <NevoKeyboard
          layout="qwerty"
          onKey={(c) => setName((n) => (n + c).slice(0, PREFERRED_NAME_MAX))}
          onBackspace={() => setName((n) => n.slice(0, -1))}
          onReturn={() => nameInputRef.current?.blur()}
          className="fixed inset-x-0 bottom-0 z-40"
        />
      )}

      <SavedNote saved={saved} />
    </div>
  );
}

/**
 * Accessibility, as frame 27 draws it on both routes: Reduced motion, Text
 * size with its live sample, and High contrast.
 *
 * The three are the global, persisted preferences from
 * `AccessibilityContext`: a change takes effect across the whole app at once
 * and is kept on the learner's account (SCRUM-226; a /me learner's since
 * e820f78, ME-K1). `onKept` runs only once a choice is KEPT, not on the tap
 * (D112). The choice applies at once either way; a write that fails just
 * says nothing.
 */
function AccessibilitySection({ onKept }: { onKept: () => void }) {
  const {
    reducedMotion,
    highContrast,
    textSize,
    setReducedMotion,
    setHighContrast,
    setTextSize,
  } = useAccessibility();
  const savedOnceKept = (kept: Promise<boolean>) =>
    void kept.then((ok) => {
      if (ok) onKept();
    });

  return (
    <>
      <SectionHeading>Accessibility</SectionHeading>
      <SettingRow label="Reduced motion">
        <Switch
          checked={reducedMotion}
          onCheckedChange={(v) => {
            savedOnceKept(setReducedMotion(v));
          }}
          aria-label="Reduced motion"
          size="lg"
        />
      </SettingRow>

      <div className="py-3.5">
        <div className="flex items-center justify-between">
          <span className="text-[15px] text-nevo-near-black">Text size</span>
          <div className="flex gap-1 rounded-full bg-nevo-near-black/6 p-[3px]">
            {TEXT_SIZES.map((size) => (
              <button
                key={size.id}
                type="button"
                aria-pressed={textSize === size.id}
                onClick={() => {
                  savedOnceKept(setTextSize(size.id));
                }}
                className={cn(
                  TEXT_SIZE_BUTTON,
                  textSize === size.id
                    ? "bg-nevo-navy text-nevo-cream"
                    : "text-nevo-near-black",
                )}
              >
                {size.label}
              </button>
            ))}
          </div>
        </div>
        {/* A live sample — scales with the whole app via the content zoom. */}
        <p className="mt-3 text-[15px] text-nevo-near-black/72">
          The quick brown fox
        </p>
      </div>

      <SettingRow label="High contrast">
        <Switch
          checked={highContrast}
          onCheckedChange={(v) => {
            savedOnceKept(setHighContrast(v));
          }}
          aria-label="High contrast"
          size="lg"
        />
      </SettingRow>
    </>
  );
}

/** "Saved" for 1.7s each time a choice is kept, as frame 27 draws it. */
function useSavedFlash() {
  const [saved, setSaved] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(
    () => () => {
      if (timer.current) clearTimeout(timer.current);
    },
    [],
  );
  const flashSaved = useCallback(() => {
    setSaved(true);
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => setSaved(false), 1700);
  }, []);
  return { saved, flashSaved };
}

/** The "Saved" note: quiet, transient, non-blocking. */
function SavedNote({ saved }: { saved: boolean }) {
  return (
    <div
      role="status"
      aria-live="polite"
      className={cn(
        "pointer-events-none fixed bottom-6 left-1/2 z-10 flex -translate-x-1/2 items-center gap-2 rounded-full bg-nevo-cream-elevated px-4 py-2 shadow-elevation-3 transition-all duration-200",
        saved ? "translate-y-0 opacity-100" : "translate-y-2 opacity-0",
      )}
    >
      <span className="flex size-5 items-center justify-center rounded-full bg-nevo-navy">
        <Check className="size-3 text-nevo-cream" strokeWidth={2.8} />
      </span>
      <span className="text-sm font-medium text-nevo-near-black">Saved</span>
    </div>
  );
}

function SectionHeading({ children }: { children: React.ReactNode }) {
  return (
    <h2 className="mt-8 mb-3 text-base font-semibold text-nevo-near-black">
      {children}
    </h2>
  );
}

function SettingRow({
  label,
  children,
}: {
  label: string;
  children: React.ReactNode;
}) {
  return (
    <div className="flex items-center justify-between py-3.5">
      <span className="text-[15px] text-nevo-near-black">{label}</span>
      {children}
    </div>
  );
}
