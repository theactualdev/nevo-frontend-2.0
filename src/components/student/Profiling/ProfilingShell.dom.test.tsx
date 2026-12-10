import { afterEach, describe, expect, it } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { ProfilingShell } from "./ProfilingShell";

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
 * still draws. The tablet's are the ones drawn today; Student brings them to
 * their frame (letters 18 tall, a 68 bar), and moves that pin with them.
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
      expect.arrayContaining(["sm:min-h-11", "sm:pt-6", "sm:px-8"]),
    );
    expect(classes(wordmark)).toEqual(
      expect.arrayContaining(["sm:top-6", "sm:left-8", "sm:h-[18px]"]),
    );
    expect(classes(body)).toEqual(expect.arrayContaining(["sm:px-8", "sm:py-8"]));
  });
});
