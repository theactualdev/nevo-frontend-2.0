import { afterEach, describe, expect, it } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { AvatarBubble, ProfilingShell } from "./ProfilingShell";

/**
 * THE RUN'S CORNER AND EDGES ON A DESKTOP. The run's frames (Nevo Grid Span
 * Frame and the rest of onboarding-assessment, the school's and /me's byte
 * for byte) draw them larger on a desktop than on a tablet: padding 32 to 40,
 * the wordmark's row 24 to 26 down, its letters 18 to 19 tall, and the bar
 * 26 above a 44 row, 70 in all. The school's run sits in the tablet frame on
 * a desktop, where `lg:` does not apply (D207); /me's does not (design's
 * CLAUDE.md, 19 Nov), and draws them. jsdom lays nothing out, so these pin
 * the classes that do it, on both sides (the Hub, 10 Dec): the desktop's
 * under `lg:`, and the tablet's under `sm:`, which the school's boxed run
 * still draws - at its frame's sizes since 10 Dec (letters 18 tall, a 68 bar;
 * they had been 16.8 and 56).
 */

afterEach(cleanup);

function renderShell() {
  render(
    <ProfilingShell filled={0} active={0}>
      <p>the task</p>
    </ProfilingShell>,
  );
  const wordmark = screen.getByAltText("Nevo");
  const bar = wordmark.parentElement!;
  const body = screen.getByText("the task").parentElement!;
  return { wordmark, bar, body };
}

const classes = (el: Element) => el.className.split(/\s+/);

describe("the profiling run on a desktop", () => {
  it("draws the frame's bar: 26 above a 44 row, 70 in all, and 40 at the sides", () => {
    const { bar } = renderShell();

    expect(classes(bar)).toEqual(
      expect.arrayContaining(["lg:min-h-[70px]", "lg:pt-[26px]", "lg:px-10"]),
    );
  });

  it("puts the wordmark at the frame's desktop corner, 26 down and 40 in, its letters 19 tall", () => {
    const { wordmark } = renderShell();

    // The file carries a clear edge around its letters (336 by 108 of 344 by
    // 116), so 19-tall letters take a 20.4 image, as on 07.
    expect(classes(wordmark)).toEqual(
      expect.arrayContaining(["lg:top-[26px]", "lg:left-10", "lg:h-[20.4px]"]),
    );
  });

  it("pads the task 40 all round, as the frame's desktop body does", () => {
    const { body } = renderShell();

    expect(classes(body)).toEqual(expect.arrayContaining(["lg:px-10", "lg:py-10"]));
  });

  it("keeps the tablet's under `sm:`, which the school's run draws boxed on a desktop, where `lg:` is off", () => {
    const { wordmark, bar, body } = renderShell();

    expect(classes(bar)).toEqual(
      expect.arrayContaining(["sm:pt-6", "sm:px-8"]),
    );
    expect(classes(wordmark)).toEqual(
      expect.arrayContaining(["sm:top-6", "sm:left-8"]),
    );
    expect(classes(body)).toEqual(expect.arrayContaining(["sm:px-8", "sm:py-8"]));
  });
});

/*
 * THE TABLET'S AND THE PHONE'S, AT THEIR FRAMES' SIZES (the Hub, 10 Dec). The
 * frames' bar is 24 above a 44 row: their `min-height: 44px` sits inside the
 * padding (content-box), where Tailwind's border-box put the 24 inside the
 * 44, and the bar drew 56. And the letters: 18 tall on a tablet and 16 on a
 * phone take a 19.3 and a 17.2 image, the file's clear edge around them (336
 * by 108 of 344 by 116); they drew 16.8 and 14.9.
 */
describe("the profiling run on a tablet and a phone", () => {
  it("draws the tablet's bar 68 tall, 24 above a 44 row", () => {
    const { bar } = renderShell();

    expect(classes(bar)).toContain("sm:min-h-[68px]");
    expect(classes(bar)).not.toContain("sm:min-h-11");
  });

  it("draws the tablet's letters 18 tall", () => {
    const { wordmark } = renderShell();

    expect(classes(wordmark)).toContain("sm:h-[19.3px]");
    expect(classes(wordmark)).not.toContain("sm:h-[18px]");
  });

  it("draws the phone's letters 16 tall", () => {
    const { wordmark } = renderShell();

    expect(classes(wordmark)).toContain("h-[17.2px]");
    expect(classes(wordmark)).not.toContain("h-4");
  });
});

/*
 * THE BUBBLE'S ROW HOLDS WHAT ITS BOARD'S FRAME HOLDS IT TO: 420 on most,
 * 440 on Dot Comparison (3B) and 460 on Word Conflict (2C), whose lines are
 * longer. The modules say which; these pin that the row takes it.
 */
describe("the instruction bubble's width", () => {
  const row = () =>
    screen.getByText("Say it").closest('[role="status"]')!.parentElement!;

  it("holds to 420 when its board says nothing", () => {
    render(<AvatarBubble text="Say it" />);

    expect(classes(row())).toContain("max-w-[420px]");
  });

  it("holds to 440 or 460 when its board's frame does", () => {
    const { unmount } = render(<AvatarBubble text="Say it" cap={440} />);
    expect(classes(row())).toContain("max-w-[440px]");
    expect(classes(row())).not.toContain("max-w-[420px]");
    unmount();

    render(<AvatarBubble text="Say it" cap={460} />);
    expect(classes(row())).toContain("max-w-[460px]");
    expect(classes(row())).not.toContain("max-w-[420px]");
  });
});
