import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { LessonPlayer } from "./LessonPlayer";
import type { Lesson } from "@/lib/types";
import type { MeHeldWords } from "@/components/me/app/heldWords";

/**
 * A FLAGGED PASSAGE OF A /ME LEARNER'S OWN UPLOAD, AS IT PLAYS (Lydia, 8 Dec,
 * M26, her rulings §20).
 *
 * The safety check flagged it and the server released it (ruling A, 24 Nov).
 * Lydia's words:
 *  - the mark sits on the section where it is: "Checked and released.";
 *  - the naming line beneath the lesson: "One part of this lesson was checked
 *    before release.";
 *  - no message and no interruption, and nothing that invites the learner to
 *    guess which rule was involved.
 *
 * Beneath the lesson is read as beneath its title: at the top of the reading
 * column, on the first section only, where the teacher's note sits, so it is
 * read once before starting and scrolls away like a note, not a banner. No
 * frame draws either line yet.
 *
 * "One part" is true of one passage only, so two or more are named by
 * nothing until Lydia has words for them; each section still carries its mark.
 */

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), back: vi.fn() }),
}));
vi.mock("@/hooks", () => ({
  useLesson: () => ({ setActiveLesson: vi.fn() }),
  useSignals: () => ({ trackEvent: vi.fn() }),
}));
vi.mock("@/hooks/useRuntimeAdaptation", () => ({
  useRuntimeAdaptation: () => ({ suggestion: null, breakSuggestion: null }),
}));
vi.mock("@/hooks/useLessonProgress", () => ({
  useLessonProgress: () => ({ sessionId: null, report: vi.fn() }),
}));
vi.mock("@/context/AccessibilityContext", () => ({
  useAccessibility: () => ({ textSize: "regular", reducedMotion: false }),
  TEXT_ZOOM: { regular: 1 },
}));

/** Lydia's open words (`ME_HELD_WORDS`), set per test; none by default. */
const held = vi.hoisted(() => ({ words: {} as Partial<MeHeldWords> }));
vi.mock("@/components/me/app/heldWords", async (importOriginal) => {
  const real = await importOriginal<typeof import("@/components/me/app/heldWords")>();
  return {
    ...real,
    get ME_HELD_WORDS() {
      return { ...real.ME_HELD_WORDS, ...held.words };
    },
  };
});

const MARK = "Checked and released.";
const NAMING = "One part of this lesson was checked before release.";

const lessonWith = (
  flagged: string[],
  checkedParts?: number,
): Lesson =>
  ({
    id: "lesson-1",
    title: "Things Fall Apart",
    ...(checkedParts === undefined ? {} : { checkedParts }),
    segments: ["seg-1", "seg-2", "seg-3"].map((id) => ({
      id,
      modalities: ["text"],
      text: { heading: id, body: { default: `Body of ${id}.` } },
      ...(flagged.includes(id) ? { checkedBeforeRelease: true } : {}),
    })),
  }) as unknown as Lesson;

const next = () => fireEvent.click(screen.getByRole("button", { name: /next/i }));

afterEach(() => {
  cleanup();
  held.words = {};
});

describe("the mark on a released section", () => {
  it("says Checked and released. on the flagged section, where it is", () => {
    render(<LessonPlayer lesson={lessonWith(["seg-2"], 1)} plan={null} />);
    expect(screen.queryByText(MARK)).toBeNull();

    next();

    expect(screen.getByText("Body of seg-2.")).toBeInTheDocument();
    const mark = screen.getByText(MARK);
    // Before the section's own words, in the reading column with them.
    expect(
      mark.compareDocumentPosition(screen.getByText("Body of seg-2.")) &
        Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
    expect(mark.closest(".overflow-y-auto")).not.toBeNull();
  });

  it("leaves the next section, which was not flagged, unmarked", () => {
    render(<LessonPlayer lesson={lessonWith(["seg-2"], 1)} plan={null} />);
    next();
    next();

    expect(screen.getByText("Body of seg-3.")).toBeInTheDocument();
    expect(screen.queryByText(MARK)).toBeNull();
  });

  it("is a quiet line: no alert, no status, no dialog, nothing to press", () => {
    render(<LessonPlayer lesson={lessonWith(["seg-1"], 1)} plan={null} />);
    const mark = screen.getByText(MARK);

    expect(mark.closest("[role=alert],[role=status],[role=dialog],button,a")).toBeNull();
    expect(mark).toHaveClass("text-nevo-near-black/68");
  });
});

describe("the naming line beneath the lesson", () => {
  it("names the one checked part, on the first section", () => {
    render(<LessonPlayer lesson={lessonWith(["seg-2"], 1)} plan={null} />);
    const line = screen.getByText(NAMING);

    expect(line.closest(".overflow-y-auto")).not.toBeNull();
    expect(line.closest("[role=alert],[role=status],[role=dialog]")).toBeNull();
    expect(line).toHaveClass("text-nevo-near-black/68");
  });

  it("is read once, not over every section", () => {
    render(<LessonPlayer lesson={lessonWith(["seg-2"], 1)} plan={null} />);
    next();

    expect(screen.queryByText(NAMING)).toBeNull();
    expect(screen.getByText(MARK)).toBeInTheDocument();
  });

  it("comes before the mark where the first section is the flagged one", () => {
    render(<LessonPlayer lesson={lessonWith(["seg-1"], 1)} plan={null} />);

    expect(
      screen.getByText(NAMING).compareDocumentPosition(screen.getByText(MARK)) &
        Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
  });

  it("says nothing of two released parts, which one part would not be true of", () => {
    render(
      <LessonPlayer lesson={lessonWith(["seg-1", "seg-3"], 2)} plan={null} />,
    );

    expect(screen.queryByText(NAMING)).toBeNull();
    expect(screen.getByText(MARK)).toBeInTheDocument();
  });

  it("says nothing on a lesson the check released whole", () => {
    render(<LessonPlayer lesson={lessonWith([])} plan={null} />);

    expect(screen.queryByText(NAMING)).toBeNull();
    expect(screen.queryByText(MARK)).toBeNull();
  });
});

describe("the naming line for two or more checked parts (Lydia, M40)", () => {
  it("names them in her words once she gives them, where the one-part line goes", () => {
    held.words = { checkedParts: "SOME PARTS" };
    render(
      <LessonPlayer lesson={lessonWith(["seg-1", "seg-3"], 2)} plan={null} />,
    );

    expect(screen.getByText("SOME PARTS")).toBeInTheDocument();
    expect(screen.queryByText(NAMING)).toBeNull();
    // Before the mark, as the one-part line is.
    expect(
      screen.getByText("SOME PARTS").compareDocumentPosition(screen.getByText(MARK)) &
        Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
  });

  it("leaves one checked part to its own line", () => {
    held.words = { checkedParts: "SOME PARTS" };
    render(<LessonPlayer lesson={lessonWith(["seg-2"], 1)} plan={null} />);

    expect(screen.getByText(NAMING)).toBeInTheDocument();
    expect(screen.queryByText("SOME PARTS")).toBeNull();
  });
});
