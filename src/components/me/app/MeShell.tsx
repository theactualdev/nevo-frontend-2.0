"use client";

import Image from "next/image";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import { ChevronLeft } from "lucide-react";
import { BottomNav, Sidebar } from "@/components/shared";
import { StudentAvatar } from "@/components/shared/StudentAvatar";
import { useSessionLapse } from "@/hooks/useSessionLapse";
import { useSessionRefresh } from "@/hooks/useSessionRefresh";
import { useMeAccount } from "./MeAccount";
import {
  ME_NAV,
  ME_PROFILE_HREF,
  isMeBareRoute,
  isMeOnboarding,
  isMeProfilePage,
  meActiveHref,
  meHasBottomNav,
  mePhoneTop,
  meProfileBack,
} from "./meNav";

/**
 * The phone's top bar: one height, 60, on every page (Lydia, 8 Dec, §24).
 * The frames drew 56 on some and 60 on others, and a bar that changes height
 * between Home and Progress reads as the page jumping.
 */
const BAR_HEIGHT = "h-[60px]";

/**
 * The width the content holds above 1,440: what it has at 1,440 beside the
 * rail as it is, 1,440 less the rail's own width (`Sidebar`: `w-60` open,
 * `w-16` collapsed). Written in the rail's own units, so the content stays
 * where it was at any root font size.
 */
const CONTENT_HOLD = {
  open: "max-w-[calc(1440px_-_var(--spacing)*60)]",
  collapsed: "max-w-[calc(1440px_-_var(--spacing)*16)]",
} as const;

/**
 * THE /me SHELL: the rail on tablet and desktop, and on a phone what each
 * page's frame draws (`meNav`): the bottom nav on its own tabs' pages only,
 * and above the page the wordmark and disc, a Back control, the wordmark
 * alone or nothing. Around every /me page but onboarding, the lesson player
 * and the enquiry page, which are drawn bare. Built from the school route's
 * own pieces (`Sidebar`, `BottomNav`, `StudentAvatar`), which the /me frames
 * reuse. The bottom nav takes its own frame's flat strip (`look="strip"`,
 * the Hub, 8 Dec); the school's phones keep the card.
 *
 * What the school's shell carries and this does not, each because /me has no
 * route for it today: the notification bell, Ask Nevo, Downloads and the
 * offline shelf (closed to /me, e074d67), and the consent holds, which are a
 * school child's. The pause host is the layout's, beside the gate (28b, 28d).
 *
 * The learner's own disc is the default shape: the look they would choose is
 * set on Profile, whose edits are closed to /me today.
 *
 * WIDER THAN 1,440 (the Hub, 10 Dec). Design's binding rule (ii), 16 Nov:
 * "Content holds its maximum width and centres, with the ground extending
 * either side." The rail is chrome, not content, so it stays on the left
 * edge at every width, full height, as the teacher's and admin's shells keep
 * theirs. The content holds the width it has at 1,440 beside the rail as it
 * is (`CONTENT_HOLD`) and centres in the space right of the rail, cream
 * either side. So on 1,920 the content lands where it did when the whole
 * frame held at 1,440 and centred; only the rail moves. At 1,440 and below
 * nothing changes. The hold is the shell's, because some pages (MePlan,
 * MeProgress) hold no width of their own.
 */
export function MeShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname() ?? "";
  const router = useRouter();
  // Renews the session before it expires, and says so when it cannot - here,
  // not on a tab, so they cover onboarding and the player too.
  useSessionRefresh();
  useSessionLapse();
  const account = useMeAccount();

  // Collapsed to match the server render, then open from 1,280 (Lydia, 16
  // Nov, SCRUM-347), as the school's shell does.
  const [collapsed, setCollapsed] = useState(true);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setCollapsed(!window.matchMedia("(min-width: 1280px)").matches);
  }, []);

  // The page Profile was opened from, for the Back control on Profile's pages
  // on a phone: the last page outside them, and never a bare one.
  const openedFrom = useRef<string | null>(null);
  useEffect(() => {
    if (!isMeBareRoute(pathname) && !isMeProfilePage(pathname)) {
      openedFrom.current = pathname;
    }
  }, [pathname]);

  if (isMeBareRoute(pathname)) {
    // The text size applies in the player and the enquiry form, where the
    // reading is - never in onboarding, whose tasks are sized and timed to
    // measure.
    return (
      <div
        data-nevo-console="student"
        className={isMeOnboarding(pathname) ? "contents" : "nevo-text-zoom"}
      >
        {children}
      </div>
    );
  }

  const activeHref = meActiveHref(pathname);
  const top = mePhoneTop(pathname);
  const name = railNameOf(account.firstName, account.lastName);

  return (
    <div
      data-nevo-console="student"
      // The window's full width: the rail stays on its left edge, and the
      // content beside it holds and centres (`CONTENT_HOLD`).
      className="flex h-[100dvh] w-full bg-nevo-cream text-nevo-near-black"
    >
      <div className="hidden shrink-0 md:block">
        <Sidebar
          items={ME_NAV}
          activeHref={activeHref}
          user={{
            name,
            initials: initialsOf(account.firstName, account.lastName),
            avatar: <StudentAvatar className="size-10" />,
            href: ME_PROFILE_HREF,
          }}
          collapsed={collapsed}
          onToggle={setCollapsed}
        />
      </div>

      {/* Above 1,440 it holds and centres right of the rail. Its hold eases
          over the rail's own 200ms, so the content slides as the rail folds. */}
      <div
        className={`relative mx-auto flex min-w-0 flex-1 flex-col transition-[max-width] duration-200 ${
          collapsed ? CONTENT_HOLD.collapsed : CONTENT_HOLD.open
        }`}
      >
        {top === "back" ? (
          // The Back control alone in the bar.
          <header className={`flex ${BAR_HEIGHT} shrink-0 items-center px-3 md:hidden`}>
            <button
              type="button"
              aria-label="Back"
              onClick={() => router.push(meProfileBack(pathname, openedFrom.current))}
              className="flex size-11 cursor-pointer items-center justify-center rounded-[10px] transition-colors hover:bg-nevo-near-black/[0.06] active:bg-nevo-near-black/[0.12]"
            >
              <ChevronLeft className="size-6 text-nevo-near-black" strokeWidth={2} />
            </button>
          </header>
        ) : top !== "none" ? (
          <header
            className={`flex ${BAR_HEIGHT} shrink-0 items-center justify-between px-5 md:hidden`}
          >
            {/* 15, so its letters stand 14 as the frames' do: the file
                carries a clear edge around them, 336 by 108 of 344 by 116. */}
            <Image
              src="/brand/nevo-wordmark.png"
              alt="Nevo"
              width={344}
              height={116}
              priority
              className="h-[15px] w-auto"
            />
            {top === "brand" && (
              <Link
                href={ME_PROFILE_HREF}
                aria-label="Profile"
                // Nevo Home Frame's nevo-press (the Hub, 8 Dec). Tailwind 4
                // presses with the `scale` property, so `scale` is what eases.
                className="flex size-10 cursor-pointer rounded-full [transition:scale_120ms_ease-out,filter_150ms_ease] hover:brightness-[0.985] active:scale-[0.98]"
              >
                <StudentAvatar className="size-full" />
              </Link>
            )}
          </header>
        ) : null}

        {/* Only the content region scrolls; the rail and the nav stay put. */}
        <main className="nevo-text-zoom min-h-0 flex-1 overflow-y-auto">
          <div className="flex min-h-full flex-col">{children}</div>
        </main>

        {meHasBottomNav(pathname) && (
          <div className="shrink-0 md:hidden">
            <BottomNav items={ME_NAV} activeHref={activeHref} look="strip" />
          </div>
        )}
      </div>
    </div>
  );
}

/**
 * The open rail's name, as Nevo Sidebar Rail draws it: the first name and
 * the last initial, "Ada K." (the Hub, 8 Dec). The first name alone when
 * there is no last name, and nothing when there is no first name.
 */
function railNameOf(first?: string | null, last?: string | null): string {
  const given = first?.trim() ?? "";
  const initial = Array.from(last?.trim() ?? "")[0]?.toUpperCase();
  return given && initial ? `${given} ${initial}.` : given;
}

function initialsOf(first?: string | null, last?: string | null): string {
  return [first, last]
    .map((part) => part?.trim()[0]?.toUpperCase() ?? "")
    .join("");
}
