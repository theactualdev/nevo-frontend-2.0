import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { LessonPlayer } from "./LessonPlayer";
import { rechunkParts } from "./TextSegment";
import { ADJUSTMENT_ACTIONS, DENSITY } from "@/lib/constants";
import type { AdaptationPlan, Lesson, TextContent } from "@/lib/types";

/**
 * RE-CHUNKING, 17d S4 (Hub, 30 Nov; audit SL-086). The engine sends `rechunk`
 * after a miss where the re-teaching recommends smaller parts, and reshapes
 * nothing itself. "A section that was one screen becomes several, with fewer
 * items on each. It arrives mid-section with no announcement - no 'we've split
 * this up', no chunk numbers, no '2 of 5'. The child simply finds fewer things
 * on the screen and moves through them with the ordinary forward chevron."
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

afterEach(() => {
  cleanup();
  trackEvent.mockReset();
});

const THREE = "One idea here. A second idea here. A third idea here.";
const CHUNKS = [
  { id: "c1", text: "One idea here." },
  { id: "c2", text: "A second idea here." },
  { id: "c3", text: "A third idea here." },
];
const TEXT: TextContent = {
  heading: "Inside a leaf",
  body: { default: THREE },
  readingChunks: CHUNKS,
} as TextContent;

const LESSON = {
  id: "photo-1",
  title: "Photosynthesis",
  segments: [
    { id: "seg-1", modalities: ["text"], text: TEXT },
    {
      id: "seg-2",
      modalities: ["text"],
      text: { heading: "Making sugar", body: { default: THREE }, readingChunks: CHUNKS },
    },
  ],
} as unknown as Lesson;

const RECHUNK: AdaptationPlan = {
  lessonId: "photo-1",
  segments: [],
  adjustment: ADJUSTMENT_ACTIONS.RECHUNK,
};
const NONE: AdaptationPlan = { lessonId: "photo-1", segments: [] };

const next = () => fireEvent.click(screen.getByRole("button", { name: "Next" }));
const back = () => fireEvent.click(screen.getByRole("button", { name: "Previous" }));

describe("the engine's rechunk (17d S4)", () => {
  it("shows the section's first server chunk alone, and says nothing about it", () => {
    render(<LessonPlayer lesson={LESSON} plan={RECHUNK} />);

    expect(screen.getByText("One idea here.")).toBeInTheDocument();
    expect(screen.queryByText("A second idea here.")).toBeNull();
    // No control of its own and nothing announced: the chevrons are the way.
    expect(screen.queryByRole("button", { name: "Tap to continue" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Keep going" })).toBeNull();
    expect(document.body.textContent).not.toMatch(/split|smaller parts|2 of 3/i);
    expect(screen.getByRole("button", { name: "Next" })).toBeEnabled();
  });

  it("moves through the parts with Next, then on to the next section", () => {
    render(<LessonPlayer lesson={LESSON} plan={RECHUNK} />);

    next();
    expect(screen.getByText("A second idea here.")).toBeInTheDocument();
    expect(screen.queryByText("One idea here.")).toBeNull();
    expect(screen.getByRole("heading", { name: "Inside a leaf" })).toBeInTheDocument();

    next();
    expect(screen.getByText("A third idea here.")).toBeInTheDocument();

    next();
    expect(screen.getByRole("heading", { name: "Making sugar" })).toBeInTheDocument();
  });

  it("goes back a part with Back, within the section", () => {
    render(<LessonPlayer lesson={LESSON} plan={RECHUNK} />);
    next();
    next();

    back();

    expect(screen.getByText("A second idea here.")).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Inside a leaf" })).toBeInTheDocument();
    back();
    expect(screen.getByText("One idea here.")).toBeInTheDocument();
    // On the first part of the first section, Back has nowhere to go.
    expect(screen.getByRole("button", { name: "Previous" })).toBeDisabled();
  });

  it("is only for the section it was given for: the next reads whole", () => {
    render(<LessonPlayer lesson={LESSON} plan={RECHUNK} />);
    next();
    next();
    next();

    expect(screen.getByRole("heading", { name: "Making sugar" })).toBeInTheDocument();
    for (const c of CHUNKS) expect(screen.getByText(c.text)).toBeInTheDocument();
  });

  it("is not drawn without the engine's instruction", () => {
    render(<LessonPlayer lesson={LESSON} plan={NONE} />);

    // The passage whole, its chunks one after another (17c).
    for (const c of CHUNKS) expect(screen.getByText(c.text)).toBeInTheDocument();
  });
});

describe("rechunkParts", () => {
  it("gives the server's chunks of a body that would read whole", () => {
    expect(rechunkParts(TEXT, null, false)).toEqual(CHUNKS);
  });

  it("gives none where the body is already read in parts, or has fewer than two", () => {
    // The attention accommodation and Slower already go a part at a time.
    expect(rechunkParts(TEXT, null, true)).toBeUndefined();
    expect(rechunkParts(TEXT, DENSITY.SLOWER, false)).toBeUndefined();
    expect(
      rechunkParts({ ...TEXT, readingChunks: [CHUNKS[0]] } as TextContent, null, false),
    ).toBeUndefined();
    expect(
      rechunkParts({ ...TEXT, readingChunks: undefined } as TextContent, null, false),
    ).toBeUndefined();
  });
});
