import { afterEach, describe, expect, it } from "vitest";
import { cleanup, render, screen, within } from "@testing-library/react";
import { BookOpen, House, Sprout } from "lucide-react";
import { BottomNav } from "./BottomNav";
import type { NavItem } from "./Sidebar";

/**
 * The school's phones draw Design System v2 §6's floating card, with a navy
 * tile and a violet bar on the marked tab. /me draws its own frame, Nevo
 * Bottom Nav: a flat strip, cleared for /me alone by the Hub (8 Dec, the
 * design check). So the strip is a look a caller asks for, and leaving it
 * out changes nothing.
 */

const ITEMS: NavItem[] = [
  { label: "Home", href: "/me/home", icon: House },
  { label: "Lessons", href: "/me/lessons", icon: BookOpen },
  { label: "Progress", href: "/me/progress", icon: Sprout },
];

/** Works for an svg too, whose className is not a string. */
const classesOf = (el: Element | null | undefined) =>
  (el?.getAttribute("class") ?? "").split(/\s+/);

const primary = () => screen.getByRole("navigation", { name: "Primary" });
const tab = (name: string) => screen.getByRole("link", { name });

afterEach(cleanup);

describe("BottomNav", () => {
  it("keeps the school's floating card when no look is asked for", () => {
    render(<BottomNav items={ITEMS} activeHref="/me/home" />);

    expect(classesOf(primary())).toEqual(
      expect.arrayContaining(["rounded-[16px]", "p-2", "shadow-elevation-1"]),
    );
    // The marked tab: a navy tile, with the violet bar above it.
    expect(tab("Home").querySelector(".bg-nevo-navy")).not.toBeNull();
    expect(tab("Home").querySelector(".bg-nevo-violet")).not.toBeNull();
    // Design System v2 §7's dense icon.
    const icon = tab("Home").querySelector("svg");
    expect(icon?.getAttribute("width")).toBe("20");
    expect(icon?.getAttribute("stroke-width")).toBe("1.75");
  });
});

describe("BottomNav, /me's strip (Nevo Bottom Nav)", () => {
  const strip = () =>
    render(<BottomNav items={ITEMS} activeHref="/me/home" look="strip" />);

  it("is flat, full width and 64 tall, under a hairline", () => {
    strip();
    const classes = classesOf(primary());

    expect(classes).toEqual(
      expect.arrayContaining([
        "w-full",
        "border-t",
        "border-nevo-near-black/8",
        "bg-nevo-cream-elevated",
        "px-2",
      ]),
    );
    expect(classes).not.toContain("rounded-[16px]");
    expect(classes).not.toContain("shadow-elevation-1");
  });

  it("keeps clear of a phone's home indicator, below its 64", () => {
    strip();

    expect(classesOf(primary())).toEqual(
      expect.arrayContaining([
        "h-[calc(4rem+env(safe-area-inset-bottom))]",
        "pb-[env(safe-area-inset-bottom)]",
      ]),
    );
  });

  it("marks the learner's tab in navy alone: no tile, no bar", () => {
    strip();
    const home = tab("Home");

    expect(home).toHaveAttribute("aria-current", "page");
    expect(home.querySelector(".bg-nevo-navy")).toBeNull();
    expect(home.querySelector(".bg-nevo-violet")).toBeNull();
    expect(classesOf(home.querySelector("svg")?.parentElement)).toContain(
      "text-nevo-navy",
    );
    expect(classesOf(within(home).getByText("Home"))).toEqual(
      expect.arrayContaining(["font-medium", "text-nevo-navy"]),
    );
  });

  it("draws the other tabs in near-black at 68%", () => {
    strip();

    for (const name of ["Lessons", "Progress"]) {
      expect(tab(name)).not.toHaveAttribute("aria-current");
      expect(classesOf(tab(name).querySelector("svg")?.parentElement)).toContain(
        "text-nevo-near-black/68",
      );
      expect(classesOf(within(tab(name)).getByText(name))).toContain(
        "text-nevo-near-black/68",
      );
    }
  });

  it("draws its icons at 24, stroke 2, the shapes the caller gives", () => {
    strip();

    for (const name of ["Home", "Lessons", "Progress"]) {
      const icon = tab(name).querySelector("svg");
      expect(icon?.getAttribute("width")).toBe("24");
      expect(icon?.getAttribute("stroke-width")).toBe("2");
    }
    expect(classesOf(tab("Progress").querySelector("svg"))).toContain(
      "lucide-sprout",
    );
  });

  it("presses each tab to 0.92", () => {
    strip();

    for (const name of ["Home", "Lessons", "Progress"]) {
      expect(classesOf(tab(name))).toContain("active:scale-[0.92]");
    }
  });
});
