import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
} from "@testing-library/react";
import { LessonPlayer } from "./LessonPlayer";
import { SIGNAL_EVENT_TYPES } from "@/lib/constants";
import type { AdaptationPlan, Lesson } from "@/lib/types";
import { pageScrolledColumn } from "@/test/readingColumn";

/**
 * The UDL accommodations were computed, shown to the teacher as active, and
 * never applied to the child.
 *
 * `AdaptationPlan.accommodations` is read by the player — a spacious body for
 * `reading`, a chunked flow and dimmed chrome for `attention` — and
 * `toAdaptationPlan` never set the field. It was permanently undefined for
 * every signed-in child. The only plan that ever carried one was the authored
 * mock, which only a signed-OUT visitor sees: the demo had the accommodation
 * and the SEND learner it was built for did not, while the teacher's screen
 * said "Support Nevo has turned on".
 *
 * THE SECOND HALF, AND THE REASON THIS COULD NOT SIMPLY BE SWITCHED ON. A
 * chunk always fits, so its column has no room to scroll and any scroll of it
 * reads as the bottom - of one part. Sent as a `scroll` mark, every chunked
 * segment would report the whole segment read however little the child saw.
 * It would have corrupted the signal for exactly the children the
 * accommodation exists to help, since only they are ever chunked.
 *
 * jsdom lays nothing out, so the column is given a height and scrolled the way
 * the real one is - by the page - with `pageScrolledColumn`.
 */

const { trackEvent } = vi.hoisted(() => ({ trackEvent: vi.fn() }));
vi.mock("@/hooks", () => ({
  useLesson: () => ({ setActiveLesson: vi.fn() }),
  useSignals: () => ({ trackEvent }),
}));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), back: vi.fn() }),
}));
vi.mock("@/hooks/useLessonProgress", () => ({
  useLessonProgress: () => ({ sessionId: null, report: vi.fn() }),
}));
vi.mock("@/hooks/useRuntimeAdaptation", () => ({
  useRuntimeAdaptation: () => ({ suggestion: null, breakSuggestion: null }),
}));
vi.mock("@/context/AccessibilityContext", () => ({
  useAccessibility: () => ({ textSize: "regular", reducedMotion: false }),
  TEXT_ZOOM: { regular: 1 },
}));

/*
 * THREE CHUNKS, DELIBERATELY. The parts are the server's reading chunks and
 * nothing else (B114): a body with fewer than two is drawn whole, with no
 * parts, no pause and no continue control. The factory the sibling suites use
 * produces a body with none, so an attention test built on it would exercise
 * none of this and quietly assert nothing.
 */
const THREE = "One idea here. A second idea here. A third idea here.";
const CHUNKS = [
  { id: "c1", text: "One idea here." },
  { id: "c2", text: "A second idea here." },
  { id: "c3", text: "A third idea here." },
];

const segment = (
  id: string,
  heading: string,
  readingChunks: { id: string; text: string }[] = CHUNKS,
) => ({
  id,
  modalities: ["text"] as const,
  text: { heading, body: { default: THREE }, readingChunks },
});

const LESSON = {
  id: "frac-3",
  title: "Fractions Lesson 3",
  segments: [segment("seg-1", "Numerators"), segment("seg-2", "Denominators")],
} as unknown as Lesson;

/** A chunked segment, then one with no text to chunk. */
const THEN_AUDIO = {
  ...LESSON,
  segments: [
    segment("seg-1", "Numerators"),
    {
      id: "seg-2",
      modalities: ["audio"],
      audio: { title: "Denominators", transcript: "Listen to this." },
    },
  ],
} as unknown as Lesson;

const planWith = (
  accommodations: AdaptationPlan["accommodations"],
): AdaptationPlan => ({ lessonId: "frac-3", segments: [], accommodations });

/** The hold before the pause's Continue becomes usable. */
const PAUSE_MS = 4_000;

/**
 * Move to the next part the way a child does: ask, wait out the breathing
 * pause, continue. The wait is not optional — Continue is `disabled` until the
 * pause has passed, so a test that skips the clock clicks a dead control and
 * then fails somewhere else entirely.
 */
const nextPart = () => {
  fireEvent.click(screen.getByRole("button", { name: "Tap to continue" }));
  act(() => {
    vi.advanceTimersByTime(PAUSE_MS);
  });
  fireEvent.click(screen.getByRole("button", { name: "Continue" }));
};

/** Scroll the page well past a short column, so all of it has been on screen. */
const scrollColumn = (container: HTMLElement) =>
  pageScrolledColumn(container, { height: 300 }).scrollPageTo(2_000);

/** The segments a `scroll` mark was sent for. */
const scrolledSegments = () =>
  trackEvent.mock.calls
    .filter((c) => c[0] === SIGNAL_EVENT_TYPES.SCROLL)
    .map((c) => c[1].segmentId);

beforeEach(() => {
  trackEvent.mockReset();
});

afterEach(() => {
  cleanup();
});

describe("an accommodation the plan carries reaches the child", () => {
  it("chunks the body when attention is on", () => {
    // The whole defect in one assertion: this is what the teacher is told is
    // happening, and what never happened.
    render(
      <LessonPlayer lesson={LESSON} plan={planWith({ attention: true })} />,
    );

    expect(screen.getByRole("button", { name: "Tap to continue" })).toBeInTheDocument();
    expect(screen.getByText("One idea here.")).toBeInTheDocument();
    expect(screen.queryByText(/A third idea here/)).not.toBeInTheDocument();
  });

  it("leaves the body whole when it is not", () => {
    // The other half of the same claim — without this, a test that always
    // chunked would pass against a build that always chunked.
    render(
      <LessonPlayer lesson={LESSON} plan={planWith({ attention: false })} />,
    );

    expect(screen.queryByRole("button", { name: "Tap to continue" })).toBeNull();
    for (const { text } of CHUNKS)
      expect(screen.getByText(text)).toBeInTheDocument();
  });

  it("leaves the body whole when the plan carries no accommodations at all", () => {
    // The state every signed-in child was actually in.
    render(<LessonPlayer lesson={LESSON} plan={planWith(undefined)} />);

    expect(screen.queryByRole("button", { name: "Tap to continue" })).toBeNull();
  });
});

describe("what a chunked segment reports having been read", () => {
  it("raises no scroll mark for one part of the body", () => {
    /*
     * THE ONE THAT MATTERS. A chunk always fits, so a scroll of its column
     * reads as the bottom - and `depthRatio: 1` would tell the engine a child
     * who saw a third of the segment had read all of it.
     */
    const { container } = render(
      <LessonPlayer lesson={LESSON} plan={planWith({ attention: true })} />,
    );

    scrollColumn(container);

    expect(scrolledSegments()).toEqual([]);
  });

  it("still raises them for a segment that is not chunked", () => {
    // The behaviour the chunk rule must not break: an unchunked column that
    // is scrolled is the segment, and says so.
    const { container } = render(<LessonPlayer lesson={LESSON} plan={null} />);

    scrollColumn(container);

    expect(scrolledSegments()).toEqual(["seg-1", "seg-1", "seg-1", "seg-1"]);
  });

  /*
   * B114: NO CHUNKS, NO PARTS - and then the body is the segment, read by its
   * scroll like any other. It used to be cut into sentences on the device.
   */
  it.each([
    ["no chunks", []],
    ["one chunk", [{ id: "c1", text: THREE }]],
  ])(
    "draws a body with %s whole under attention, and reads it by its scroll",
    (_, chunks) => {
      const { container } = render(
        <LessonPlayer
          lesson={
            {
              ...LESSON,
              segments: [segment("seg-1", "Numerators", chunks)],
            } as unknown as Lesson
          }
          plan={planWith({ attention: true })}
        />,
      );

      expect(
        screen.queryByRole("button", { name: "Tap to continue" }),
      ).toBeNull();
      expect(screen.getByText(THREE)).toBeInTheDocument();
      // Not one part claiming to be all of it: the column's own scroll says
      // how far down the child read.
      scrollColumn(container);
      expect(scrolledSegments()).toEqual(["seg-1", "seg-1", "seg-1", "seg-1"]);
    },
  );

  it("does not carry one segment's chunking onto the next", () => {
    /*
     * The report is stamped with a segment id rather than cleared on change,
     * because React runs child effects before parent ones — a reset here would
     * wipe the incoming segment's fresh report instead of the outgoing one's.
     * This is the test that a stale report cannot silence the next segment.
     *
     * Read to the end first, because Next is only there on the last part now
     * (37c).
     */
    vi.useFakeTimers();
    try {
      const { container } = render(
        <LessonPlayer lesson={THEN_AUDIO} plan={planWith({ attention: true })} />,
      );

      nextPart();
      nextPart();
      fireEvent.click(screen.getByRole("button", { name: "Next" }));
      scrollColumn(container);

      expect(scrolledSegments()).toContain("seg-2");
      expect(scrolledSegments()).not.toContain("seg-1");
    } finally {
      vi.useRealTimers();
    }
  });
});

describe("the way on under the attention accommodation (37c)", () => {
  /*
   * The frame draws no chevron row while parts are left: "Tap to continue" is
   * the only way on. The row was only dimmed, so Next skipped Parts 2 and 3.
   */
  it("offers no Next while parts are left", () => {
    vi.useFakeTimers();
    try {
      render(
        <LessonPlayer lesson={LESSON} plan={planWith({ attention: true })} />,
      );
      expect(screen.queryByRole("button", { name: "Next" })).toBeNull();

      nextPart();
      expect(screen.queryByRole("button", { name: "Next" })).toBeNull();
    } finally {
      vi.useRealTimers();
    }
  });

  it("brings Next back on the last part, which has no continue of its own", () => {
    vi.useFakeTimers();
    try {
      render(
        <LessonPlayer lesson={LESSON} plan={planWith({ attention: true })} />,
      );

      nextPart();
      nextPart();

      expect(screen.getByRole("button", { name: "Next" })).toBeEnabled();
    } finally {
      vi.useRealTimers();
    }
  });

  it("leaves Next alone when attention is off", () => {
    render(
      <LessonPlayer lesson={LESSON} plan={planWith({ attention: false })} />,
    );

    expect(screen.getByRole("button", { name: "Next" })).toBeEnabled();
  });
});

describe("the chrome dim", () => {
  const header = () =>
    screen.getByRole("button", { name: "Exit lesson" }).closest("header")!;

  it("is the attention accommodation's 30%", () => {
    render(
      <LessonPlayer lesson={LESSON} plan={planWith({ attention: true })} />,
    );

    expect(header()).toHaveClass("opacity-30");
  });

  it("is applied by no instruction now that modulate_density is gone (SCRUM-180)", () => {
    render(
      <LessonPlayer
        lesson={LESSON}
        plan={
          {
            ...planWith(undefined),
            adjustment: "modulate_density",
          } as unknown as AdaptationPlan
        }
      />,
    );

    expect(header().className).not.toMatch(/opacity-\d/);
  });
});

describe("the breathing pause", () => {
  it("does not offer Continue before the pause has passed", () => {
    /*
     * It was hidden with `opacity-0` and `pointer-events-none`, which stops a
     * mouse and stops nothing else: the control stayed in the tab order and a
     * screen reader announced a live "Continue" immediately. A child on a
     * keyboard or switch access could skip the pause without knowing it was
     * there.
     *
     * Asserted through `disabled` rather than visibility on purpose — jsdom
     * loads no stylesheet, so an opacity class is invisible to the test and an
     * assertion on it would pass either way.
     */
    vi.useFakeTimers();
    try {
      render(
        <LessonPlayer lesson={LESSON} plan={planWith({ attention: true })} />,
      );

      fireEvent.click(screen.getByRole("button", { name: "Tap to continue" }));

      expect(screen.getByRole("button", { name: "Continue" })).toBeDisabled();
    } finally {
      vi.useRealTimers();
    }
  });

  it("draws the frame's quiet ring above its line, with no countdown (37c, handoff 28 Nov)", () => {
    vi.useFakeTimers();
    try {
      render(
        <LessonPlayer lesson={LESSON} plan={planWith({ attention: true })} />,
      );
      fireEvent.click(screen.getByRole("button", { name: "Tap to continue" }));

      const ring = document.querySelector("[data-rest-ring]");
      expect(ring).not.toBeNull();
      expect(ring).toHaveAttribute("aria-hidden");
      const line = screen.getByText("Take a breath. Ready when you are.");
      expect(
        ring!.compareDocumentPosition(line) & Node.DOCUMENT_POSITION_FOLLOWING,
      ).toBeTruthy();
      // Nothing counts down to the way on.
      expect(document.body.textContent).not.toMatch(/\d+\s*(s|sec|seconds)\b/);
      act(() => {
        vi.advanceTimersByTime(4_000);
      });
      expect(screen.getByRole("button", { name: "Continue" })).toBeEnabled();
      expect(screen.getByRole("button", { name: "Continue" })).toHaveClass("font-semibold");
    } finally {
      vi.useRealTimers();
    }
  });
});

describe("the reading accommodation beyond the text segment (D30, audit 46)", () => {
  /*
   * "Typographic support applies everywhere, with no exceptions." It reached
   * the text segment and the checks, and a child with reading support met
   * every picture's caption at 13px and every transcript at the size it was
   * drawn for everyone else.
   */
  const MEDIA = {
    id: "frac-3",
    title: "Fractions Lesson 3",
    segments: [
      {
        id: "seg-1",
        modalities: ["visual"],
        visual: {
          heading: "Look closely",
          art: { id: "not-shipped", alt: "", caption: "A leaf in the sun." },
        },
      },
      {
        id: "seg-2",
        modalities: ["audio"],
        audio: { title: "Listen", transcript: "Listen to this." },
      },
    ],
  } as unknown as Lesson;

  const typeOf = (text: string) => screen.getByText(text).className;

  it("sets a picture's caption in the accommodation's type", () => {
    render(<LessonPlayer lesson={MEDIA} plan={planWith({ reading: true })} />);

    expect(typeOf("A leaf in the sun.")).toContain("leading-[2]");
    expect(typeOf("A leaf in the sun.")).toContain("text-[18px]");
  });

  it("sets a recording's transcript in it", () => {
    render(<LessonPlayer lesson={MEDIA} plan={planWith({ reading: true })} />);
    fireEvent.click(screen.getByRole("button", { name: "Next" }));
    fireEvent.click(screen.getByRole("button", { name: "Show transcript" }));

    expect(typeOf("Listen to this.")).toContain("leading-[2]");
    expect(typeOf("Listen to this.")).toContain("text-[18px]");
    // Never smaller than it is drawn for everyone: 19px on a desktop stays.
    expect(typeOf("Listen to this.")).toContain("xl:text-[19px]");
  });

  it("leaves both as drawn when it is off", () => {
    render(<LessonPlayer lesson={MEDIA} plan={planWith({ reading: false })} />);

    expect(typeOf("A leaf in the sun.")).toContain("text-[13px]");
    fireEvent.click(screen.getByRole("button", { name: "Next" }));
    fireEvent.click(screen.getByRole("button", { name: "Show transcript" }));
    expect(typeOf("Listen to this.")).not.toContain("leading-[2]");
  });
});

/**
 * 37C AS A STATE OF THE PLAYER (QA 30; the Lesson Player Frame's `rest`):
 * the chrome stays - exit, title, progress - and the rest takes the column's
 * place, with no section heading, no controls and no arrows. Continue comes
 * back at the next part.
 */
describe("the rest between parts, inside the player (37c)", () => {
  it("is a state of the player, and Continue comes back at the next part", () => {
    vi.useFakeTimers();
    try {
      render(<LessonPlayer lesson={LESSON} plan={planWith({ attention: true })} />);
      expect(screen.getByText("One idea here.")).toBeInTheDocument();

      fireEvent.click(screen.getByRole("button", { name: "Tap to continue" }));

      expect(document.querySelector("[data-player-state='rest']")).not.toBeNull();
      expect(screen.getByRole("button", { name: "Exit lesson" })).toBeInTheDocument();
      expect(screen.queryByRole("heading", { name: "Numerators" })).toBeNull();
      expect(screen.queryByRole("button", { name: "Next" })).toBeNull();

      act(() => {
        vi.advanceTimersByTime(PAUSE_MS);
      });
      fireEvent.click(screen.getByRole("button", { name: "Continue" }));

      expect(document.querySelector("[data-player-state='rest']")).toBeNull();
      expect(screen.getByRole("heading", { name: "Numerators" })).toBeInTheDocument();
      expect(screen.getByText("A second idea here.")).toBeInTheDocument();
      expect(screen.queryByText("One idea here.")).toBeNull();
    } finally {
      vi.useRealTimers();
    }
  });

  it("asks before leaving from the rest, as anywhere in a lesson", () => {
    render(<LessonPlayer lesson={LESSON} plan={planWith({ attention: true })} />);
    fireEvent.click(screen.getByRole("button", { name: "Tap to continue" }));

    fireEvent.click(screen.getByRole("button", { name: "Exit lesson" }));

    expect(screen.getByRole("dialog")).toBeInTheDocument();
  });
});
