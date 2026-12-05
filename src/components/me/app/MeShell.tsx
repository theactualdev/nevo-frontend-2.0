"use client";

import Image from "next/image";
import Link from "next/link";
import { useEffect, useState } from "react";
import { usePathname } from "next/navigation";
import { BottomNav, Sidebar } from "@/components/shared";
import { StudentAvatar } from "@/components/shared/StudentAvatar";
import { useSessionLapse } from "@/hooks/useSessionLapse";
import { useSessionRefresh } from "@/hooks/useSessionRefresh";
import { useMeAccount } from "./MeAccount";
import { ME_NAV, ME_PROFILE_HREF, isMeBareRoute, isMeOnboarding } from "./meNav";

/**
 * THE /me SHELL: the rail on tablet and desktop, the bottom nav and a top bar
 * on a phone, around every /me page but onboarding and the lesson player,
 * which are drawn bare. Built from the school route's own pieces (`Sidebar`,
 * `BottomNav`, `StudentAvatar`), which the /me frames reuse.
 *
 * What the school's shell carries and this does not, each because /me has no
 * route for it today: the notification bell, Ask Nevo, Downloads and the
 * offline shelf (closed to /me, e074d67), and the consent holds, which are a
 * school child's. The pause host comes with 28b in /me words (wave 2).
 *
 * The learner's own disc is the default shape: the look they would choose is
 * set on Profile, whose edits are closed to /me today.
 */
export function MeShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname() ?? "";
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

  if (isMeBareRoute(pathname)) {
    // The text size applies in the player, where the reading is - never in
    // onboarding, whose tasks are sized and timed to measure.
    return (
      <div
        data-nevo-console="student"
        className={isMeOnboarding(pathname) ? "contents" : "nevo-text-zoom"}
      >
        {children}
      </div>
    );
  }

  const within = (href: string) => pathname === href || pathname.startsWith(`${href}/`);
  const activeHref = within(ME_PROFILE_HREF)
    ? ME_PROFILE_HREF
    : ME_NAV.find((item) => within(item.href))?.href;
  const name = account.firstName?.trim() ?? "";

  return (
    <div
      data-nevo-console="student"
      // Above 1,440 it holds and centres (Lydia, 16 Nov, SCRUM-347).
      className="mx-auto flex h-[100dvh] w-full max-w-[1440px] bg-nevo-cream text-nevo-near-black"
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

      <div className="relative flex min-w-0 flex-1 flex-col">
        <header className="flex h-[60px] shrink-0 items-center justify-between px-5 md:hidden">
          <Image
            src="/brand/nevo-wordmark.png"
            alt="Nevo"
            width={344}
            height={116}
            priority
            className="h-[14px] w-auto"
          />
          <Link
            href={ME_PROFILE_HREF}
            aria-label="Profile"
            aria-current={activeHref === ME_PROFILE_HREF ? "page" : undefined}
            className="flex size-10 cursor-pointer rounded-full transition-[filter] hover:brightness-110"
          >
            <StudentAvatar className="size-full" />
          </Link>
        </header>

        {/* Only the content region scrolls; the rail and the nav stay put. */}
        <main className="nevo-text-zoom min-h-0 flex-1 overflow-y-auto">
          <div className="flex min-h-full flex-col">{children}</div>
        </main>

        <div className="shrink-0 px-3 pb-3 md:hidden">
          <BottomNav items={ME_NAV} activeHref={activeHref} />
        </div>
      </div>
    </div>
  );
}

function initialsOf(first?: string | null, last?: string | null): string {
  return [first, last]
    .map((part) => part?.trim()[0]?.toUpperCase() ?? "")
    .join("");
}
