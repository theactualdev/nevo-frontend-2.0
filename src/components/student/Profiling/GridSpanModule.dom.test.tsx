import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { GridSpanModule } from "./GridSpanModule";
import { gridSpanConfig } from "@/lib/profiling/bands";
import { BaselineCapture } from "@/lib/profiling/capture";
import { holdAmbientAudio, playTapSound } from "@/lib/profiling/tapSound";

const { releaseAmbient } = vi.hoisted(() => ({ releaseAmbient: vi.fn() }));
vi.mock("@/lib/profiling/tapSound", () => ({
  playTapSound: vi.fn(),
  holdAmbientAudio: vi.fn(() => releaseAmbient),
}));

/**
 * The SS band's dual task recorded which button was pressed and nothing about
 * whether it was right - and `reduceGridSpan` never read the event at all, so
 * the one thing distinguishing the SS baseline reached the vector in no form.
 *
 * That is worse than a missing field. A dual task works by imposing load while
 * the sequence is held; a child who taps True at every check is pressing a
 * button, not carrying load, and unmarked they looked identical to one who did
 * both.
 *
 * THE DUAL TASK ITSELF IS A DESIGN RULING (30 Sep 2026): it is drawn in neither
 * the Grid Span frame nor the prototype, and design approved it as built after
 * QA reported it as broken. These tests failing because it was removed means
 * the ruling was missed, not that the frames won.
 */

const checks = (capture: BaselineCapture) =>
  capture.stream
    .filter((e) => e.kind === "check_answer")
    .map((e) => e.payload as Record<string, unknown>);

/** Run the playback out so the check appears. */
const watchItPlay = () => act(() => void vi.advanceTimersByTime(10_000));

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  vi.useRealTimers();
});

describe("GridSpanModule — the SS dual task", () => {
  it("records whether a child read the check", () => {
    const capture = new BaselineCapture("g1");
    render(
      <GridSpanModule
        config={gridSpanConfig("ss")}
        capture={capture}
        onComplete={() => {}}
      />,
    );
    watchItPlay();

    // "7 + 5 = 13" is false, and False is the answer.
    expect(screen.getByText("7 + 5 = 13")).toBeVisible();
    fireEvent.click(screen.getByText("False"));

    expect(checks(capture)[0]).toMatchObject({ correct: true });
  });

  it("records a child who just pressed True", () => {
    // The exact shape a dual task exists to catch, and the one that used to be
    // indistinguishable from doing the work.
    const capture = new BaselineCapture("g2");
    render(
      <GridSpanModule
        config={gridSpanConfig("ss")}
        capture={capture}
        onComplete={() => {}}
      />,
    );
    watchItPlay();

    fireEvent.click(screen.getByText("True"));

    expect(checks(capture)[0]).toMatchObject({ correct: false });
  });

  it("shows the child nothing either way", () => {
    // "No timers, no scores, no red" - marking is for the vector, never for
    // them. Answering moves straight on to the recall.
    render(
      <GridSpanModule config={gridSpanConfig("ss")} onComplete={() => {}} />,
    );
    watchItPlay();
    fireEvent.click(screen.getByText("True"));

    expect(screen.getByText("Now tap them in reverse")).toBeVisible();
    expect(screen.queryByText("True")).toBeNull();
  });

  it("hands focus to the grid when the check is answered, without scrolling", () => {
    // The pressed True or False went with the check, and focus fell to the
    // page from a point past the grid: the next Tab left the screen.
    const focus = vi.spyOn(HTMLElement.prototype, "focus");
    render(
      <GridSpanModule config={gridSpanConfig("ss")} onComplete={() => {}} />,
    );
    watchItPlay();
    const answer = screen.getByText("False");
    answer.focus();
    fireEvent.click(answer);

    const grid = screen.getByTestId("grid-span-grid");
    expect(document.activeElement).toBe(grid);
    expect(focus).toHaveBeenLastCalledWith({ preventScroll: true });
    // And the tiles are next in the tab order.
    expect(grid.querySelector("button")!.tabIndex).toBe(0);
    focus.mockRestore();
  });

  it("leaves focus alone when it was somewhere else", () => {
    render(
      <>
        <button type="button">Elsewhere</button>
        <GridSpanModule config={gridSpanConfig("ss")} onComplete={() => {}} />
      </>,
    );
    watchItPlay();
    const elsewhere = screen.getByText("Elsewhere");
    elsewhere.focus();
    fireEvent.click(screen.getByText("False"));

    expect(document.activeElement).toBe(elsewhere);
  });

  it("runs no check at all for the other bands", () => {
    render(
      <GridSpanModule config={gridSpanConfig("p46")} onComplete={() => {}} />,
    );
    watchItPlay();

    expect(screen.queryByText("Is this true or false?")).toBeNull();
    expect(screen.getByText("Now tap them in reverse")).toBeVisible();
  });
});

describe("GridSpanModule — each band's own span and pace", () => {
  /*
   * Every band ran the Primary 4-6 prototype's numbers: span from 3, a 660ms
   * highlight. The Module 1 frame gives P1-3 "2 → 5 · 800ms" and JSS
   * "4 → 9 · 600ms", and a six-year-old and a fourteen-year-old should not be
   * handed the same first round.
   */
  const firstPlayback = (band: "p13" | "p46" | "jss" | "ss") => {
    const capture = new BaselineCapture(`span-${band}`);
    render(
      <GridSpanModule
        config={gridSpanConfig(band)}
        capture={capture}
        onComplete={() => {}}
      />,
    );
    act(() => void vi.advanceTimersByTime(1));
    return capture.stream.find((e) => e.kind === "playback_start")?.payload;
  };

  it("starts P1-3 at two tiles, lit for 800ms", () => {
    expect(firstPlayback("p13")).toMatchObject({ length: 2, litMs: 800 });
  });

  it("starts JSS at four tiles, lit for 600ms", () => {
    expect(firstPlayback("jss")).toMatchObject({ length: 4, litMs: 600 });
  });

  it("starts SS at four tiles, lit for 600ms (D73)", () => {
    // It ran the prototype's 660 while the frame stated no time for SS.
    expect(firstPlayback("ss")).toMatchObject({ length: 4, litMs: 600 });
  });

  it("starts P4-6 at three tiles, lit for 700ms (D72)", () => {
    // Design settled the frame over the prototype's 660 on 6 Oct.
    expect(firstPlayback("p46")).toMatchObject({ length: 3, litMs: 700 });
  });

  it("takes the ceilings from the frame too", () => {
    expect(gridSpanConfig("p13").spanMax).toBe(5);
    expect(gridSpanConfig("p46").spanMax).toBe(7);
    expect(gridSpanConfig("jss").spanMax).toBe(9);
    expect(gridSpanConfig("ss").spanMax).toBe(9);
  });
});

describe("GridSpanModule — after a miss (D74)", () => {
  /*
   * Every band slowed the replay after a miss, by the prototype's 300ms lit
   * and 120ms gap per miss, up to three. Design's 6 Oct ruling is "No, for
   * every band": slowing the presentation after misses changes what is being
   * measured, and keeps the baselines from being comparable. Two misses in a
   * row, so a slowing that only starts at the second would be caught too.
   */
  const playbacksAroundTwoMisses = (band: "p13" | "p46" | "jss" | "ss") => {
    // Math.random at 0 lights tiles 0, 1, 2... in order, so the first tile
    // to tap back is the last one lit and tile 0 is always a miss.
    vi.spyOn(Math, "random").mockReturnValue(0);
    const capture = new BaselineCapture(`miss-${band}`);
    render(
      <GridSpanModule
        config={gridSpanConfig(band)}
        capture={capture}
        onComplete={() => {}}
      />,
    );
    for (let miss = 0; miss < 2; miss++) {
      watchItPlay();
      if (band === "ss") fireEvent.click(screen.getByText("False"));
      fireEvent.click(screen.getAllByRole("button", { hidden: true })[0]);
      act(() => void vi.advanceTimersByTime(2_000));
    }
    return capture.stream
      .filter((e) => e.kind === "playback_start")
      .map((e) => e.payload);
  };

  afterEach(() => vi.restoreAllMocks());

  it.each(["p13", "p46", "jss", "ss"] as const)(
    "replays %s at the pace it first played, however many misses",
    (band) => {
      const playbacks = playbacksAroundTwoMisses(band);

      expect(playbacks).toHaveLength(3);
      expect(playbacks[1]).toEqual(playbacks[0]);
      expect(playbacks[2]).toEqual(playbacks[0]);
      expect(playbacks[0]).toMatchObject({ litMs: gridSpanConfig(band).litMs });
    },
  );
});

describe("GridSpanModule — a wrong tap says nothing", () => {
  afterEach(() => vi.restoreAllMocks());

  it("nudges the tile and writes no line, then or after", () => {
    // "Try another" faded in under the grid after every miss, from the
    // prototype. The frame's nudge state has no text, and 09 says never
    // "wrong": a line that only shows after a miss says it was one.
    vi.spyOn(Math, "random").mockReturnValue(0);
    render(
      <GridSpanModule config={gridSpanConfig("p46")} onComplete={() => {}} />,
    );
    watchItPlay();
    const before = document.body.textContent;

    // Tile 0 was lit first, so tapping it first is a miss.
    fireEvent.click(screen.getAllByRole("button", { hidden: true })[0]);

    expect(document.body.textContent).toBe(before);
    expect(document.body.textContent).not.toMatch(/try another/i);
    act(() => void vi.advanceTimersByTime(300));
    expect(document.body.textContent).not.toMatch(/try another/i);
  });
});

describe("GridSpanModule — the settle (D136)", () => {
  afterEach(() => vi.restoreAllMocks());

  it("says \"That's it.\" and claims no save", () => {
    // It read "That's it. Saved." after every module, and nothing had been
    // saved: the trials are parked at the end of the run, and the device that
    // sends raw answers cannot know a send landed.
    vi.spyOn(Math, "random").mockReturnValue(0);
    render(
      <GridSpanModule config={gridSpanConfig("p46")} onComplete={() => {}} />,
    );
    // Three misses at a length end the module, which settles.
    for (let miss = 0; miss < 3; miss++) {
      watchItPlay();
      fireEvent.click(screen.getAllByRole("button", { hidden: true })[0]);
      act(() => void vi.advanceTimersByTime(1_600));
    }

    expect(screen.getByText("That's it.")).toBeInTheDocument();
    expect(document.body.textContent).not.toMatch(/saved/i);
  });
});

describe("GridSpanModule — where a tap landed", () => {
  it("records no coordinates for a tile tap (Lydia, 4 Nov)", () => {
    const capture = new BaselineCapture("coords");
    render(
      <GridSpanModule
        config={gridSpanConfig("p46")}
        capture={capture}
        onComplete={() => {}}
      />,
    );
    watchItPlay();

    fireEvent.click(screen.getAllByRole("button", { hidden: true })[0], {
      detail: 1,
      clientX: 101.5,
      clientY: 202.25,
    });

    const tap = capture.stream.find((e) => e.kind === "tap")?.payload;
    expect(tap).toBeDefined();
    expect(tap).not.toHaveProperty("x");
    expect(tap).not.toHaveProperty("y");
  });
});

/*
 * THE TAP SOUND, PRIMARY 1-3 ONLY (the Module 1 frame, BP-P13-M1: "one tap
 * sound, identical for every tile"; Lydia, 4 Nov). The same sound for every
 * tile, right or wrong, and none while the tiles are being shown.
 */
describe("GridSpanModule - the tap sound", () => {
  beforeEach(() => vi.mocked(playTapSound).mockClear());

  it("plays one soft tap when a Primary 1-3 child taps a tile, the same for any tile", () => {
    render(<GridSpanModule config={gridSpanConfig("p13")} onComplete={() => {}} />);
    watchItPlay();

    fireEvent.click(screen.getAllByRole("button", { hidden: true })[4]);

    // The same tap: nothing about which tile, or whether it was right.
    expect(vi.mocked(playTapSound).mock.calls).toEqual([[]]);
  });

  it("holds the audio session at ambient for Primary 1-3 only, and gives it back (Hub, 30 Nov)", () => {
    vi.mocked(holdAmbientAudio).mockClear();
    releaseAmbient.mockClear();
    const { unmount } = render(<GridSpanModule config={gridSpanConfig("p13")} onComplete={() => {}} />);
    expect(holdAmbientAudio).toHaveBeenCalledTimes(1);
    unmount();
    expect(releaseAmbient).toHaveBeenCalledTimes(1);

    vi.mocked(holdAmbientAudio).mockClear();
    render(<GridSpanModule config={gridSpanConfig("jss")} onComplete={() => {}} />);
    expect(holdAmbientAudio).not.toHaveBeenCalled();
  });

  it("plays nothing while the tiles are being shown", () => {
    render(<GridSpanModule config={gridSpanConfig("p13")} onComplete={() => {}} />);

    fireEvent.click(screen.getAllByRole("button", { hidden: true })[0]);

    expect(playTapSound).not.toHaveBeenCalled();
  });

  it.each(["p46", "jss", "ss"] as const)("plays nothing for the %s band", (band) => {
    render(<GridSpanModule config={gridSpanConfig(band)} onComplete={() => {}} />);
    watchItPlay();
    if (band === "ss") {
      fireEvent.click(screen.getByRole("button", { name: "True" }));
    }

    fireEvent.click(screen.getAllByRole("button", { hidden: true }).at(-1)!);

    expect(playTapSound).not.toHaveBeenCalled();
  });
});
