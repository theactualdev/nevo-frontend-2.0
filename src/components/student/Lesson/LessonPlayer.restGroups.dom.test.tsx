import { afterEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { LessonPlayer } from "./LessonPlayer";
import type { AdaptationPlan, Lesson } from "@/lib/types";

/**
 * 37C'S REST BETWEEN THE SERVER'S GROUPS TOO (Lydia, 8 Dec, L141, her §26).
 *
 * Under the attention accommodation a lesson's text is read a part at a
 * time, with the rest and its ring between parts. Where the server sends
 * reading groups - every lesson it sends today - the groups were read
 * straight on from one to the next, so a child with the accommodation saw
 * the rest only in a lesson without groups. Now the rest comes between
 * groups too: "so the accommodation shows in every lesson". Her L7 note is
 * that a pause between chunks is what makes the change visible.
 *
 * A group the server marks `pauseAfter` keeps 17e's pause, the engine's own
 * (rule 5); the rest is between the others. And a child without the
 * accommodation, reading by groups because the engine asked for a pause
 * somewhere, goes straight on between unmarked groups as before.
 */

vi.mock("@/hooks", () => ({
  useLesson: () => ({ setActiveLesson: vi.fn() }),
  useSignals: () => ({ trackEvent: vi.fn() }),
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

/** The rest's ring runs before Continue is offered (37c). */
const PAUSE_MS = 4_000;

const BODY = "One idea here. A second idea here. A third idea here.";
const CHUNKS = [
  { id: "c1", text: "One idea here." },
  { id: "c2", text: "A second idea here." },
  { id: "c3", text: "A third idea here." },
];
type Group = { id: string; chunkIds: string[]; pauseAfter: boolean };

const lessonWith = (groups: Group[]) =>
  ({
    id: "frac-3",
    title: "Fractions Lesson 3",
    segments: ["Numerators", "Denominators"].map((heading, i) => ({
      id: `s${i + 1}`,
      modalities: ["text"],
      text: {
        heading,
        body: { default: BODY },
        readingChunks: CHUNKS,
        readingGroups: groups,
      },
    })),
  }) as unknown as Lesson;

const plan = (attention: boolean): AdaptationPlan => ({
  lessonId: "frac-3",
  segments: [],
  ...(attention ? { accommodations: { attention: true } } : {}),
});

const UNMARKED: Group[] = [
  { id: "g1", chunkIds: ["c1"], pauseAfter: false },
  { id: "g2", chunkIds: ["c2"], pauseAfter: false },
  { id: "g3", chunkIds: ["c3"], pauseAfter: false },
];

const tapOn = () =>
  fireEvent.click(screen.getByRole("button", { name: "Tap to continue" }));
const resting = () => document.querySelector("[data-player-state='rest']");
const pausing = () =>
  screen.queryByRole("heading", { name: "A good place to pause" });

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe("under the attention accommodation, between groups", () => {
  it("rests between two groups the server did not mark, then comes back at the next", () => {
    vi.useFakeTimers();
    render(<LessonPlayer lesson={lessonWith(UNMARKED)} plan={plan(true)} />);
    expect(screen.getByText("One idea here.")).toBeInTheDocument();

    tapOn();

    expect(resting()).not.toBeNull();
    expect(pausing()).toBeNull();
    expect(screen.queryByText("One idea here.")).toBeNull();

    act(() => {
      vi.advanceTimersByTime(PAUSE_MS);
    });
    fireEvent.click(screen.getByRole("button", { name: "Continue" }));

    expect(resting()).toBeNull();
    expect(screen.getByRole("heading", { name: "Numerators" })).toBeInTheDocument();
    expect(screen.getByText("A second idea here.")).toBeInTheDocument();
    expect(screen.queryByText("One idea here.")).toBeNull();
  });

  it("rests between every pair, not only the first", () => {
    vi.useFakeTimers();
    render(<LessonPlayer lesson={lessonWith(UNMARKED)} plan={plan(true)} />);
    tapOn();
    act(() => {
      vi.advanceTimersByTime(PAUSE_MS);
    });
    fireEvent.click(screen.getByRole("button", { name: "Continue" }));

    tapOn();

    expect(resting()).not.toBeNull();
  });

  it("keeps 17e's pause after a group the server marks, rather than the rest", () => {
    render(
      <LessonPlayer
        lesson={lessonWith([
          { id: "g1", chunkIds: ["c1", "c2"], pauseAfter: true },
          { id: "g2", chunkIds: ["c3"], pauseAfter: false },
        ])}
        plan={plan(true)}
      />,
    );

    tapOn();

    expect(pausing()).toBeInTheDocument();
    expect(resting()).toBeNull();
  });
});

describe("a child without the accommodation, reading by groups", () => {
  it("goes straight on between groups the server did not mark, with no rest", () => {
    // The engine asked for a pause at the end, so this child reads by groups.
    render(
      <LessonPlayer
        lesson={lessonWith([
          { id: "g1", chunkIds: ["c1"], pauseAfter: false },
          { id: "g2", chunkIds: ["c2", "c3"], pauseAfter: true },
        ])}
        plan={plan(false)}
      />,
    );

    tapOn();

    expect(resting()).toBeNull();
    expect(pausing()).toBeNull();
    expect(screen.getByText("A second idea here.")).toBeInTheDocument();
  });
});
