import Link from "next/link";

import { cn } from "@/lib/utils";
import { Icon } from "./Icon";
import type { NavItem } from "./Sidebar";

/**
 * Nevo Bottom Navigation (Design System v2 §6) — mobile/tablet only, replaces the
 * sidebar on small screens. Violet indicator above the active item.
 *
 * `look="strip"` is /me's own frame, Nevo Bottom Nav, cleared for /me alone
 * by the Hub (8 Dec, the design check): a flat 64 strip, edge to edge under a
 * hairline; the marked tab navy, with no tile and no bar; 24px icons at
 * stroke 2; the other tabs near-black at 68%; each tab pressing to 0.92. The
 * card stays the default, so the school's phones are unchanged.
 */
export function BottomNav({
  items,
  activeHref,
  className,
  look = "card",
}: {
  items: NavItem[];
  activeHref?: string;
  className?: string;
  look?: "card" | "strip";
}) {
  const strip = look === "strip";
  return (
    <nav
      aria-label="Primary"
      className={cn(
        strip
          ? // 64 with its hairline, and below that the home indicator's room
            // on a phone that has one.
            "flex h-[calc(4rem+env(safe-area-inset-bottom))] w-full items-center border-t border-nevo-near-black/8 bg-nevo-cream-elevated px-2 pb-[env(safe-area-inset-bottom)]"
          : "flex w-full rounded-[16px] bg-nevo-cream-elevated p-2 shadow-elevation-1",
        className,
      )}
    >
      {items.map((item) => {
        const active = item.href === activeHref;
        if (strip) {
          const tone = active ? "text-nevo-navy" : "text-nevo-near-black/68";
          return (
            <Link
              key={item.href}
              href={item.href}
              aria-current={active ? "page" : undefined}
              className="flex flex-1 flex-col items-center gap-[3px] rounded-[10px] py-1.5 transition-transform duration-[90ms] ease-out active:scale-[0.92]"
            >
              <span className={cn("flex size-6 items-center justify-center", tone)}>
                <Icon icon={item.icon} strokeWidth={2} />
              </span>
              <span className={cn("text-[11px]", active && "font-medium", tone)}>
                {item.label}
              </span>
            </Link>
          );
        }
        return (
          <Link
            key={item.href}
            href={item.href}
            aria-current={active ? "page" : undefined}
            className="flex flex-1 flex-col items-center gap-1.5 py-1.5"
          >
            <span
              className={cn(
                "h-[3px] w-6 rounded-full",
                active ? "bg-nevo-violet" : "bg-transparent",
              )}
            />
            <span
              className={cn(
                "flex size-10 items-center justify-center rounded-[10px]",
                active ? "bg-nevo-navy text-nevo-cream" : "text-nevo-near-black",
              )}
            >
              <Icon icon={item.icon} size="dense" />
            </span>
            <span
              className={cn(
                "text-[11px]",
                active ? "font-medium text-nevo-navy" : "text-nevo-near-black",
              )}
            >
              {item.label}
            </span>
          </Link>
        );
      })}
    </nav>
  );
}
