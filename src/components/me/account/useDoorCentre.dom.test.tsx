import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { useDoorCentre } from "./useDoorCentre";

/**
 * A /me door centred on a phone, its lockup held once the person starts
 * (Olayinka and Lydia, 11 Dec). jsdom lays nothing out, so the space above is
 * sized here: `height` is what layout would give it while the door centres,
 * and `relayout` is a ResizeObserver telling the door it changed.
 */
let height = 0;
let watchers: Array<() => void> = [];
const relayout = (to: number) => {
  height = to;
  act(() => watchers.forEach((cb) => cb()));
};

function Door({ hold = false }: { hold?: boolean }) {
  const centre = useDoorCentre({ md: "md:h-[35.5dvh] xl:h-[30dvh]", hold });
  return (
    <div data-testid="door" {...centre.door}>
      <div data-testid="above" {...centre.above} />
      <main>
        <input aria-label="Email" />
      </main>
      <div data-testid="below" {...centre.below} />
    </div>
  );
}

const above = () => screen.getByTestId("above");
const heldAt = () => above().style.getPropertyValue("--door-held");

beforeEach(() => {
  height = 140;
  watchers = [];
  vi.spyOn(Element.prototype, "getBoundingClientRect").mockImplementation(function (this: Element) {
    return { height: this.getAttribute("data-testid") === "above" ? height : 0 } as DOMRect;
  });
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
      disconnect() {
        watchers = watchers.filter((w) => w !== this.cb);
      }
    },
  );
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe("a /me door on a phone: centred, and still once the person starts", () => {
  it("centres between two spaces, the one above 20 taller to start, both giving way first; the frame's space from 768 and none below", () => {
    render(<Door />);
    expect(above()).toHaveAttribute("aria-hidden", "true");
    expect(above()).toHaveClass("min-h-0", "w-full", "flex-[1_1_20px]", "md:flex-[0_1_auto]", "md:h-[35.5dvh]", "xl:h-[30dvh]");
    const below = screen.getByTestId("below");
    expect(below).toHaveAttribute("aria-hidden", "true");
    expect(below).toHaveClass("min-h-0", "w-full", "flex-1", "md:hidden");
  });

  it("keeps centring what it shows until the person starts", () => {
    render(<Door />);
    relayout(90);
    expect(heldAt()).toBe("");
    expect(above().className).not.toContain("--door-held");
  });

  it.each([
    ["a tap", (el: HTMLElement) => fireEvent.pointerDown(el)],
    ["a key", (el: HTMLElement) => fireEvent.keyDown(el, { key: "a" })],
    ["an input", (el: HTMLElement) => fireEvent.input(el, { target: { value: "a" } })],
  ])("holds the lockup where it is from %s, whatever the content does next", (_, start) => {
    render(<Door />);
    start(screen.getByLabelText("Email"));
    expect(heldAt()).toBe("140px");
    expect(above()).toHaveClass("max-md:h-[var(--door-held)]", "max-md:flex-[0_1_auto]");
    // A line under a field: centring again would move the lockup. It holds.
    relayout(118);
    expect(heldAt()).toBe("140px");
  });

  it("holds at the last place it centred to: a turned phone or the browser's bars before the person started", () => {
    render(<Door />);
    relayout(171);
    fireEvent.pointerDown(screen.getByLabelText("Email"));
    expect(heldAt()).toBe("171px");
  });

  it("holds when the door says so, before the person has started", () => {
    const { rerender } = render(<Door />);
    rerender(<Door hold />);
    expect(heldAt()).toBe("140px");
  });

  it("holds on a phone only: from 768 the frame's space stays", () => {
    render(<Door />);
    fireEvent.pointerDown(screen.getByLabelText("Email"));
    const classes = above().className.split(/\s+/);
    expect(classes).toEqual(expect.arrayContaining(["md:flex-[0_1_auto]", "md:h-[35.5dvh]", "xl:h-[30dvh]"]));
    expect(classes.filter((c) => c.includes("--door-held"))).toEqual(["max-md:h-[var(--door-held)]"]);
  });

  it("stops listening once it holds", () => {
    render(<Door />);
    fireEvent.pointerDown(screen.getByLabelText("Email"));
    expect(watchers).toHaveLength(0);
  });
});
