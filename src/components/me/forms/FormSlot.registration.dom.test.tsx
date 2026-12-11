import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { ApiError } from "@/lib/api/client";

const calls = vi.hoisted(() => ({ enquire: vi.fn(), joinWaitlist: vi.fn(), tiers: vi.fn() }));
vi.mock("@/lib/api/me/forms", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/api/me/forms")>();
  return { ...actual, meFormsApi: { enquire: calls.enquire, joinWaitlist: calls.joinWaitlist } };
});
// The enquiry may read the tiers before it draws; the waitlist never does.
vi.mock("@/lib/api/me/tiers", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/api/me/tiers")>();
  return { ...actual, meTiersApi: { tiers: calls.tiers } };
});
vi.mock("@/components/me/app/MeAccount", () => ({
  useMeAccount: () => ({ email: "ada@example.com" }),
}));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ back: vi.fn(), push: vi.fn(), replace: vi.fn() }),
  usePathname: () => "/",
}));
vi.mock("@/lib/api/clientErrors", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/api/clientErrors")>();
  return { ...actual, reportClientError: vi.fn() };
});

import { FormSlot } from "./FormSlot";
import {
  BURST,
  FORM_SLOT_CELEBRATES,
  FormSlotCelebration,
  formSlotBeats,
} from "./FormSlotDoor";

/**
 * Both screens on the registration pattern (design 32422c1, 9 Dec:
 * waitlist/README.md, "built on the registration pattern" and "Motion";
 * `Nevo Form Slot Frame`): the lockup centred at the top, the content under
 * it at the frame's fraction of the height from 768 and centred top to
 * bottom on a phone (Olayinka, 11 Dec), the registration field and button,
 * and the arrival one part at a time.
 */

/** e074d67's three tiers: the top one allows 25. */
const TIERS = {
  tiers: [
    { key: "free", lessonsPerMonth: 3, currency: "NGN" },
    { key: "monthly_12", lessonsPerMonth: 12, priceNaira: 2499, currency: "NGN" },
    { key: "monthly_25", lessonsPerMonth: 25, priceNaira: 6999, currency: "NGN" },
  ],
  purchasable: false,
  aboveTopTier: "contact" as const,
};

const HEADS = { waitlist: "Join the waitlist", enquiry: "Tell us what you need" } as const;
const SENT = { waitlist: "You are on the list", enquiry: "Thank you, we have it" } as const;

const open = async (which: "waitlist" | "enquiry") => {
  render(<FormSlot screen={which} />);
  return screen.findByRole("heading", { level: 1, name: HEADS[which] });
};

const sent = async (which: "waitlist" | "enquiry") => {
  await open(which);
  fireEvent.change(screen.getByLabelText("Your email"), { target: { value: "ada@example.com" } });
  fireEvent.submit(document.querySelector("form")!);
  return screen.findByRole("heading", { level: 1, name: SENT[which] });
};

const wordmark = () => screen.getByRole("img", { name: "Nevo" });
const button = (name: string) => screen.getByRole("button", { name });
/** A field's box: the registration field's, or the tall one's. */
const box = (label: string) => {
  const control = screen.getByLabelText(label);
  return control.tagName === "TEXTAREA" ? control.closest("label")! : control.closest("label")!.parentElement!;
};

/** The component's own stylesheet (`formSlot.css`), its comments out and its whitespace folded. */
const forms = (file: string) => readFileSync(join(process.cwd(), "src/components/me/forms", file), "utf8");
const css = forms("formSlot.css").replace(/\/\*[\s\S]*?\*\//g, "").replace(/\s+/g, " ");
/** The declarations of the first rule whose selector is exactly `selector`, inside `scope`. */
const rule = (scope: string, selector: string) =>
  new RegExp(`(?:^|[}\\s])${selector.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")} \\{([^}]*)\\}`).exec(scope)?.[1].trim();
const reducedBlock = /@media \(prefers-reduced-motion: reduce\) \{(.*?\}) \}/.exec(css)?.[1] ?? "";

beforeEach(() => {
  calls.enquire.mockReset().mockResolvedValue(undefined);
  calls.joinWaitlist.mockReset().mockResolvedValue(undefined);
  calls.tiers.mockReset().mockResolvedValue(TIERS);
});

describe("the door: registration's composition", () => {
  it("puts the lockup centred at the top, in the banner: icon 46, 58 from 768, 62 from 1280", async () => {
    await open("waitlist");
    const banner = screen.getByRole("banner");
    expect(banner).toContainElement(wordmark());
    expect(banner).toHaveClass("flex", "w-full", "justify-center");
    expect(banner.firstElementChild).toHaveClass("gap-[16px]", "md:gap-[20px]", "xl:gap-[22px]", "items-start");
    const icon = banner.querySelector("svg")!;
    expect(icon).toHaveAttribute("aria-hidden", "true");
    expect(icon).toHaveClass("size-[46px]", "md:size-[58px]", "xl:size-[62px]");
    expect(icon.querySelector("image")).toHaveAttribute("href", "/brand/logo-icon-purple.png");
  });

  it("crops the wordmark as the lockup crops it at each icon size (0.6353 high, 0.2412 down)", async () => {
    await open("waitlist");
    expect(wordmark().parentElement).toHaveClass(
      "mt-[11px]", "h-[29px]", "w-[90px]",
      "md:mt-[14px]", "md:h-[37px]", "md:w-[115px]",
      "xl:mt-[15px]", "xl:h-[39px]", "xl:w-[121px]",
      "overflow-hidden",
    );
    expect(wordmark()).toHaveClass(
      "size-[290px]", "-left-[105px]", "-top-[140px]",
      "md:size-[370px]", "md:-left-[134px]", "md:-top-[179px]",
      "xl:size-[390px]", "xl:-left-[142px]", "xl:-top-[189px]",
    );
    expect(decodeURIComponent(wordmark().getAttribute("src") ?? "")).toContain("/brand/logo-wordmark-purple.png");
  });

  it("centres the lockup and the content on a phone, between two spaces that give way first", async () => {
    await open("waitlist");
    const above = screen.getByRole("banner").previousElementSibling!;
    const below = screen.getByRole("main").nextElementSibling!;
    for (const space of [above, below]) {
      expect(space).toHaveAttribute("aria-hidden", "true");
      expect(space).toHaveClass("min-h-0", "w-full");
    }
    // The one above starts 20 taller, the content's own 20 of padding at its foot.
    expect(screen.getByRole("main")).toHaveClass("pb-5");
    expect(above).toHaveClass("flex-[1_1_20px]");
    expect(below).toHaveClass("flex-1");
    expect(above).not.toHaveClass("h-[31.5dvh]");
    expect(below).toHaveClass("md:hidden");
    expect(below.nextElementSibling).toBeNull();
    expect(above.parentElement).toHaveClass("relative", "flex", "h-[100dvh]", "flex-col", "items-center", "overflow-y-auto");
  });

  it("starts the lockup at the frame's fraction from 768, the space above giving way first", async () => {
    await open("waitlist");
    const above = screen.getByRole("banner").previousElementSibling!;
    expect(above).toHaveClass("md:flex-[0_1_auto]", "md:h-[33dvh]", "xl:h-[27.5dvh]");
  });

  it("sets the content the frame's gap under the lockup, one column held to 820 and centred", async () => {
    await open("waitlist");
    const main = screen.getByRole("main");
    expect(main).toHaveClass(
      "flex-none", "px-8", "md:px-16", "xl:px-20",
      "pt-5", "md:pt-10", "xl:pt-8", "2xl:pt-9", "pb-5",
    );
    expect(main.firstElementChild).toHaveClass("mx-auto", "w-full", "max-w-[820px]", "items-center", "text-center");
  });

  it("draws the frame's heading: 23, 28 from 768, 30 from 1280, on the font's own line, ten above the line", async () => {
    const heading = await open("waitlist");
    expect(heading).toHaveClass(
      "text-[23px]", "md:text-[28px]", "xl:text-[30px]",
      "leading-[normal]", "tracking-[-0.012em]", "font-semibold", "mb-2.5",
    );
    expect(heading).not.toHaveClass("md:text-[27px]");
    expect(heading).not.toHaveClass("tracking-[-0.014em]");
  });

  it("draws the registration field and button, and the enquiry's tall box at the frame's 14 / 18", async () => {
    await open("enquiry");
    for (const label of ["Your name", "Your email"]) {
      expect(box(label)).toHaveClass(
        "min-h-14", "max-w-[420px]", "rounded-[10px]", "border-[1.5px]",
        "bg-nevo-cream-elevated", "border-nevo-navy/30",
      );
    }
    const tall = box("What are you working on?");
    expect(tall).toHaveClass("min-h-[124px]", "py-3.5", "px-[18px]", "rounded-[10px]");
    expect(tall).not.toHaveClass("py-4");
    expect(tall.querySelector("span")).toHaveClass("leading-[1.2]");
    // Three rows inside the frame's 124 at every size: text-lg brings its own
    // 28px leading, which made the box 131 from 1,280, so the leading is set here.
    expect(tall.querySelector("textarea")).toHaveClass("leading-[1.4]");
    expect(button("Send")).toHaveClass("h-13", "w-full", "max-w-[420px]", "rounded-[10px]");
  });
});

/**
 * On a phone the sent state keeps the place the form gave the lockup
 * (Olayinka, 11 Dec): centred again on the shorter content, the lockup would
 * drop as the confirmation arrives. jsdom lays nothing out, so the space
 * above is sized here: `height` is what layout would give it.
 */
describe("sent, on a phone: the lockup stays where the form put it", () => {
  const above = () => screen.getByRole("banner").previousElementSibling as HTMLElement;
  const send = async (which: "waitlist" | "enquiry") => {
    fireEvent.change(screen.getByLabelText("Your email"), { target: { value: "ada@example.com" } });
    fireEvent.submit(document.querySelector("form")!);
    await screen.findByRole("heading", { level: 1, name: SENT[which] });
  };
  let height = 0;
  beforeEach(() => {
    height = 157;
    vi.spyOn(Element.prototype, "getBoundingClientRect").mockImplementation(function (this: Element) {
      return { height: this.nextElementSibling?.tagName === "HEADER" ? height : 0 } as DOMRect;
    });
  });
  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it("is not held while the form is up and untouched", async () => {
    await open("waitlist");
    expect(above().className).not.toContain("--door-held");
    expect(above().style.getPropertyValue("--door-held")).toBe("");
  });

  it("holds from the first key in the form, so a line under the field doesn't move the lockup either", async () => {
    await open("waitlist");
    fireEvent.keyDown(screen.getByLabelText("Your email"), { key: "a" });
    expect(above()).toHaveClass("max-md:h-[var(--door-held)]", "max-md:flex-[0_1_auto]");
    expect(above().style.getPropertyValue("--door-held")).toBe("157px");
  });

  it.each(["waitlist", "enquiry"] as const)(
    "%s: keeps the space the form left above the lockup, not the one the shorter content would leave",
    async (which) => {
      await open(which);
      // What centring the sent state's shorter content would give.
      height = 256;
      await send(which);
      expect(above()).toHaveClass("max-md:h-[var(--door-held)]", "max-md:flex-[0_1_auto]");
      expect(above().style.getPropertyValue("--door-held")).toBe("157px");
    },
  );

  it("takes the form's last reading when that space changed size while the form was up", async () => {
    const watchers: Array<() => void> = [];
    vi.stubGlobal(
      "ResizeObserver",
      class {
        cb: () => void;
        constructor(cb: () => void) {
          this.cb = cb;
        }
        observe() {
          watchers.push(this.cb);
        }
        disconnect() {}
      },
    );
    await open("waitlist");
    height = 140;
    for (const cb of watchers) cb();
    await send("waitlist");
    expect(above().style.getPropertyValue("--door-held")).toBe("140px");
  });

  it("leaves the frame's space from 768 alone: the hold is a phone's", async () => {
    await open("waitlist");
    await send("waitlist");
    const classes = above().className.split(/\s+/);
    expect(classes).toEqual(expect.arrayContaining(["md:flex-[0_1_auto]", "md:h-[33dvh]", "xl:h-[27.5dvh]"]));
    expect(classes.filter((c) => c.includes("--door-held"))).toEqual(["max-md:h-[var(--door-held)]"]);
  });
});

describe("cream edge to edge: the learner's canvas under every state", () => {
  const canvas = () => document.querySelector('[data-nevo-console="student"]');

  it.each(["waitlist", "enquiry"] as const)("%s: the form", async (which) => {
    await open(which);
    expect(canvas()).toHaveClass("contents");
    expect(canvas()).toContainElement(screen.getByRole("main"));
    // The outermost element FormSlot draws: straight inside what it was rendered into.
    expect(canvas()!.parentElement!.parentElement).toBe(document.body);
  });

  it.each(["waitlist", "enquiry"] as const)("%s: sent", async (which) => {
    expect(canvas()).toBeNull();
    const heading = await sent(which);
    expect(canvas()).toContainElement(heading);
  });

  it("board 28, when a send does not get through", async () => {
    calls.joinWaitlist.mockRejectedValue(new Error("the network went"));
    await open("waitlist");
    fireEvent.change(screen.getByLabelText("Your email"), { target: { value: "ada@example.com" } });
    fireEvent.submit(document.querySelector("form")!);
    expect(canvas()).toContainElement(await screen.findByRole("button", { name: "Try again" }));
  });
});

describe("back from board 28, the form is at rest: the learner has seen it arrive", () => {
  const door = () => document.querySelector("[data-form-slot-door]");
  const toBoard28 = async () => {
    calls.joinWaitlist.mockRejectedValue(new ApiError(503, "Service Unavailable"));
    await open("waitlist");
    fireEvent.change(screen.getByLabelText("Your email"), { target: { value: "ada@example.com" } });
    fireEvent.submit(document.querySelector("form")!);
    await screen.findByRole("button", { name: "Try again" });
  };

  it("arrives part by part the first time", async () => {
    await open("waitlist");
    expect(door()).not.toHaveAttribute("data-form-slot-still");
  });

  it("is at rest after Go back", async () => {
    await toBoard28();
    fireEvent.click(screen.getByRole("button", { name: "Go back" }));
    expect(screen.getByRole("heading", { level: 1, name: HEADS.waitlist })).toBeInTheDocument();
    expect(door()).toHaveAttribute("data-form-slot-still");
  });

  it("is at rest when Try again meets a 422 and marks a field", async () => {
    await toBoard28();
    calls.joinWaitlist.mockRejectedValue(
      new ApiError(422, "Unprocessable Entity", {
        detail: { errors: [{ type: "value_error", location: ["body", "email"], message: "x" }] },
      }),
    );
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    await waitFor(() => expect(screen.getByLabelText("Your email")).toHaveAttribute("aria-invalid", "true"));
    expect(door()).toHaveAttribute("data-form-slot-still");
  });

  it("keeps the lockup still when Try again gets through, and the sent state's own beats play", async () => {
    await toBoard28();
    calls.joinWaitlist.mockResolvedValue(undefined);
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    const heading = await screen.findByRole("heading", { level: 1, name: SENT.waitlist });
    expect(door()).toHaveAttribute("data-form-slot-still");
    expect(heading).toHaveClass("form-slot-rise", "[animation-delay:840ms]");
    expect(heading.closest("form")).toBeNull();
  });

  it("lands the lockup and the form's parts with no animation, and nothing else", () => {
    expect(rule(css, "[data-form-slot-still] > header.form-slot-rise")).toBe("animation-name: none;");
    expect(rule(css, "[data-form-slot-still] form .form-slot-rise")).toBe("animation-name: none;");
    expect(css).not.toMatch(/\[data-form-slot-still\] \.form-slot-rise/);
  });
});

describe("the form arrives one part at a time", () => {
  it("the waitlist: lockup, heading 200, lines 420 and 500, fields from 720, button and line beneath", async () => {
    const heading = await open("waitlist");
    expect(screen.getByRole("banner")).toHaveClass("form-slot-rise");
    expect(heading).toHaveClass("form-slot-rise", "[animation-delay:200ms]");
    const [line, line2] = Array.from(heading.parentElement!.querySelectorAll(":scope > p"));
    expect(line).toHaveClass("form-slot-rise", "[animation-delay:420ms]");
    // The second line follows the first, and takes the next beat.
    expect(line2).toHaveClass("form-slot-rise", "[h1+p+&]:[animation-delay:500ms]");
    expect(box("Your email")).toHaveClass("form-slot-rise", "[animation-delay:720ms]");
    expect(box("What are you studying? (optional)")).toHaveClass("form-slot-rise", "[animation-delay:830ms]");
    expect(button("Join the waitlist")).toHaveClass("form-slot-rise", "[animation-delay:1050ms]");
    expect(screen.getByText("We will only write to you about this.")).toHaveClass(
      "form-slot-rise",
      "[animation-delay:1260ms]",
    );
  });

  it("the enquiry: a third field 110 after the second, and the button and line beneath after it", async () => {
    await open("enquiry");
    expect(box("Your name")).toHaveClass("form-slot-rise", "[animation-delay:720ms]");
    expect(box("Your email")).toHaveClass("form-slot-rise", "[animation-delay:830ms]");
    expect(box("What are you working on?")).toHaveClass("form-slot-rise", "[animation-delay:940ms]");
    expect(button("Send")).toHaveClass("form-slot-rise", "[animation-delay:1160ms]");
    expect(screen.getByText("We read every one of these and we reply ourselves.")).toHaveClass(
      "form-slot-rise",
      "[animation-delay:1370ms]",
    );
  });

  it("counts the beats as the frame does: 720 and 110 apart, the button 110 and the line 320 past the fields", () => {
    for (const fields of [2, 3]) {
      const beats = formSlotBeats(fields);
      expect(beats.fields).toEqual(
        Array.from({ length: fields }, (_, i) => `[animation-delay:${720 + i * 110}ms]`),
      );
      expect(beats.button).toBe(`[animation-delay:${720 + fields * 110 + 110}ms]`);
      expect(beats.foot).toBe(`[animation-delay:${720 + fields * 110 + 320}ms]`);
    }
  });

  it("rises as the frame's nevoRise: 8px and a fade over 420ms on (0.33, 1, 0.68, 1), leaving each beat its own delay", () => {
    expect(forms("FormSlotDoor.tsx")).toContain('import "./formSlot.css";');
    expect(css).toMatch(
      /@keyframes form-slot-rise \{ from \{ opacity: 0; transform: translateY\(8px\); \} to \{ opacity: 1; transform: none; \} \}/,
    );
    const rise = rule(css, ".form-slot-rise");
    expect(rise).toContain("animation-name: form-slot-rise;");
    expect(rise).toContain("animation-duration: 420ms;");
    expect(rise).toContain("animation-timing-function: cubic-bezier(0.33, 1, 0.68, 1);");
    expect(rise).toContain("animation-fill-mode: both;");
    // The shorthand would put every beat back to nought.
    expect(rise).not.toMatch(/animation:|animation-delay/);
  });

  it("leaves the house's own rise as it is", () => {
    const globals = readFileSync(join(process.cwd(), "src", "app", "globals.css"), "utf8");
    expect(globals).toContain("--animate-nevo-rise: nevo-rise 240ms ease-out;");
  });
});

describe("sent: the mark first, then the words", () => {
  it("lands the circle at 220 on the house scale-in, and draws the check by its own path from 420 over 340", async () => {
    await sent("waitlist");
    const mark = document.querySelector<HTMLElement>("[data-form-slot-mark]")!;
    expect(mark).toHaveClass("motion-safe:animate-nevo-scale-in");
    expect(mark.style.animationDelay).toBe("220ms");
    const check = mark.querySelector("path")!;
    expect(check).toHaveClass("form-slot-draw", "stroke-nevo-cream");
    expect(check.style.animationDelay).toBe("420ms");
    const draw = rule(css, ".form-slot-draw");
    expect(draw).toContain("stroke-dasharray: 20;");
    expect(draw).toContain("animation-name: form-slot-draw;");
    expect(draw).toContain("animation-duration: 340ms;");
    expect(draw).toContain("animation-timing-function: cubic-bezier(0.33, 1, 0.68, 1);");
    expect(css).toMatch(
      /@keyframes form-slot-draw \{ from \{ stroke-dashoffset: 20; \} to \{ stroke-dashoffset: 0; \} \}/,
    );
  });

  it.each(["waitlist", "enquiry"] as const)("%s: the heading at 840, the line at 1060, Back at 1280", async (which) => {
    const heading = await sent(which);
    expect(heading).toHaveClass("form-slot-rise", "[animation-delay:840ms]");
    expect(heading).not.toHaveClass("[animation-delay:200ms]");
    const line = heading.nextElementSibling!;
    expect(line.tagName).toBe("P");
    expect(line).toHaveClass("form-slot-rise", "[animation-delay:1060ms]");
    expect(line).not.toHaveClass("[animation-delay:420ms]");
    expect(button("Back")).toHaveClass("form-slot-rise", "[animation-delay:1280ms]");
    expect(screen.getByRole("banner")).toContainElement(wordmark());
  });
});

describe("reduced motion", () => {
  it("lands every entrance at once, draws the check whole, and hides the celebration", () => {
    for (const scope of [reducedBlock, css]) {
      const prefix = scope === css ? 'html[data-reduced-motion="true"] ' : "";
      expect(rule(scope, `${prefix}.form-slot-rise`)).toContain("animation-name: none;");
      expect(rule(scope, `${prefix}.form-slot-draw`)).toMatch(/stroke-dasharray: none; animation-name: none;/);
      expect(rule(scope, `${prefix}.form-slot-burst`)).toContain("display: none;");
      expect(rule(scope, `${prefix}[data-form-slot-mark]`)).toContain("animation-name: none;");
    }
    expect(reducedBlock).not.toBe("");
  });
});

describe("the celebration: built, and switched off until Lydia says where (M44)", () => {
  it("is off on both screens, so a send draws none", async () => {
    expect(FORM_SLOT_CELEBRATES).toEqual({ waitlist: false, enquiry: false });
    await sent("waitlist");
    expect(document.querySelector(".form-slot-burst")).toBeNull();
  });

  it("throws forty pieces, twenty from just outside each edge, at 0.63 of the height, out of the way of everything", () => {
    const { container } = render(<FormSlotCelebration />);
    const layer = container.firstElementChild!;
    expect(layer).toHaveAttribute("aria-hidden", "true");
    expect(layer).toHaveClass("pointer-events-none", "absolute", "inset-0", "overflow-hidden", "z-[2]");
    const pieces = Array.from(layer.children) as HTMLElement[];
    expect(pieces).toHaveLength(40);
    for (const piece of pieces) {
      expect(piece).toHaveClass("form-slot-burst", "absolute", "rounded-full");
      expect(piece.style.top).toBe("63%");
      // A share of the screen's width, as the frame throws a share of its own, capped at 560.
      expect(piece.style.getPropertyValue("--x")).toMatch(/^calc\(min\(62vw, 560px\) \* -?[\d.]+\)$/);
      expect(piece.style.getPropertyValue("--y")).toMatch(/^calc\(min\(62vw, 560px\) \* -[\d.]+\)$/);
      expect(piece.style.getPropertyValue("--r")).toMatch(/^-?\d+deg$/);
      expect(piece.style.animationDelay).toMatch(/^\d+ms$/);
    }
    expect(pieces.filter((p) => p.style.left === "-8px")).toHaveLength(20);
    expect(pieces.filter((p) => p.style.right === "-8px")).toHaveLength(20);
  });

  it("uses her three colours and nothing else, as thin slips and small dots", () => {
    expect(new Set(BURST.map((p) => p.colour))).toEqual(new Set(["#3b3f6e", "#9a9ccb", "#c7c9e5"]));
    for (const p of BURST) {
      expect([
        [3.5, 12],
        [6, 6],
      ]).toContainEqual([p.width, p.height]);
    }
  });

  it("throws inward and up, 20 to 72 degrees, up to 62 per cent of the width, starting 700 to 860 and running 1500", () => {
    for (const p of BURST) {
      expect(p.degrees).toBeGreaterThanOrEqual(16);
      expect(p.degrees).toBeLessThanOrEqual(76);
      expect(Math.sign(p.x)).toBe(p.side === "left" ? 1 : -1);
      expect(p.y).toBeLessThan(0);
      expect(Math.hypot(p.x, p.y)).toBeLessThanOrEqual(1);
      expect(p.delay).toBeGreaterThanOrEqual(700);
      expect(p.delay).toBeLessThanOrEqual(860);
    }
    const burst = rule(css, ".form-slot-burst");
    expect(burst).toContain("animation-name: form-slot-burst;");
    expect(burst).toContain("animation-duration: 1500ms;");
    expect(burst).toContain("animation-timing-function: cubic-bezier(0.14, 0.72, 0.3, 1);");
  });

  it("draws the frame's own throw: its seed, in its order", () => {
    // The frame's generator, as `Nevo Form Slot Frame` writes it (design 32422c1).
    let seed = 20261209;
    const rnd = () => {
      seed = (seed * 1103515245 + 12345) % 2147483648;
      return seed / 2147483648;
    };
    const colours = ["#3b3f6e", "#9a9ccb", "#c7c9e5"];
    const frame: Array<{ deg: number; reach: number; slip: boolean; colour: string; r: number; delay: number }> = [];
    for (let side = -1; side <= 1; side += 2) {
      for (let i = 0; i < 20; i++) {
        const deg = 20 + (i / 19) * 52 + (rnd() * 8 - 4);
        const reach = 0.58 + rnd() * 0.42;
        const slip = rnd() > 0.42;
        const colour = colours[Math.floor(rnd() * colours.length)];
        const r = Math.round(rnd() * 520 - 260);
        const delay = 700 + Math.round(rnd() * 160);
        frame.push({ deg, reach, slip, colour, r, delay });
      }
    }
    expect(BURST).toHaveLength(40);
    BURST.forEach((p, i) => {
      expect(p.degrees).toBeCloseTo(frame[i].deg, 6);
      expect(p.colour).toBe(frame[i].colour);
      expect(p.rotate).toBe(frame[i].r);
      expect(p.delay).toBe(frame[i].delay);
      expect(p.width).toBe(frame[i].slip ? 3.5 : 6);
      const rad = (frame[i].deg * Math.PI) / 180;
      expect(p.x).toBeCloseTo(Math.cos(rad) * frame[i].reach * (i < 20 ? 1 : -1), 6);
      expect(p.y).toBeCloseTo(-Math.sin(rad) * frame[i].reach, 6);
    });
  });
});
