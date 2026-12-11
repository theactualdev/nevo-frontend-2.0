import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { LessonPlayer } from "./LessonPlayer";
import type { MeHeldWords } from "@/components/me/app/heldWords";
import type { Lesson } from "@/lib/types";

/**
 * WHERE A PART HELD FOR SAFETY WAS, AS A /ME LESSON PLAYS (Teslim's ME-K27;
 * Lydia, 8 Dec, M27, her rulings §20; M41, open).
 *
 * A held part never reaches the learner: the student read drops it, and the
 * lesson says which visible section it came after (`heldSections`, null when
 * it came first), with Lydia's message where her ruling has one (self-harm).
 *
 * The place is the top of the section after it. There, Lydia's line for the
 * other refusals (M27 c), "This part is held for safety review. The rest of
 * the lesson is below.", is true as she wrote it. It is M41's to confirm, so
 * it is a slot (`ME_HELD_WORDS.heldPart`): empty, nothing is drawn, as today.
 * After the last section nothing is below, so nothing is drawn there either.
 *
 * The self-harm message (M27 b) ends "send it to us and we'll look at it",
 * and that holds only while somebody reads support@ (her M31; `ME_SUPPORT`).
 * The app can't cut words out of the server's sentence, so the message waits
 * on the switch, and the general line never stands in for it.
 */

const held = vi.hoisted(() => ({
  words: {} as Partial<MeHeldWords>,
  support: false,
}));

vi.mock("@/components/me/app/heldWords", async (importOriginal) => {
  const real = await importOriginal<typeof import("@/components/me/app/heldWords")>();
  return {
    ...real,
    get ME_HELD_WORDS() {
      return { ...real.ME_HELD_WORDS, ...held.words };
    },
  };
});
vi.mock("@/lib/api/me/support", async (importOriginal) => {
  const real = await importOriginal<typeof import("@/lib/api/me/support")>();
  return {
    ...real,
    get ME_SUPPORT() {
      return held.support
        ? {
            email: real.ME_SUPPORT_EMAIL,
            href: `mailto:${real.ME_SUPPORT_EMAIL}`,
          }
        : null;
    },
  };
});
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

/** Standing in for M41's answer: her M27 (c) words, as she wrote them. */
const LINE =
  "This part is held for safety review. The rest of the lesson is below.";
const MESSAGE =
  "Nevo can't teach this one. The passage on page 2 tells a reader to harm themselves and keep it from an adult, and that isn't something Nevo will teach. If you think that's wrong, send it to us and we'll look at it.";

const lessonWith = (
  heldParts?: { after: string | null; message?: string }[],
): Lesson =>
  ({
    id: "lesson-1",
    title: "Things Fall Apart",
    ...(heldParts ? { heldParts } : {}),
    segments: ["seg-1", "seg-2", "seg-3"].map((id) => ({
      id,
      modalities: ["text"],
      text: { heading: id, body: { default: `Body of ${id}.` } },
    })),
  }) as unknown as Lesson;

const next = () => fireEvent.click(screen.getByRole("button", { name: /next/i }));
const before = (a: HTMLElement, b: HTMLElement) =>
  Boolean(a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING);

afterEach(() => {
  cleanup();
  held.words = {};
  held.support = false;
});

describe("the line where a held part was (M27 c, M41)", () => {
  it("draws nothing while M41 is unanswered, as today", () => {
    render(<LessonPlayer lesson={lessonWith([{ after: "seg-1" }])} plan={null} />);
    next();

    expect(screen.getByText("Body of seg-2.")).toBeInTheDocument();
    expect(screen.queryByText(LINE)).toBeNull();
  });

  it("sits at the top of the section after the held part, once it has words", () => {
    held.words = { heldPart: LINE };
    render(<LessonPlayer lesson={lessonWith([{ after: "seg-1" }])} plan={null} />);
    expect(screen.queryByText(LINE)).toBeNull();

    next();

    const line = screen.getByText(LINE);
    expect(before(line, screen.getByText("Body of seg-2."))).toBe(true);
    expect(line.closest(".overflow-y-auto")).not.toBeNull();
  });

  it("sits at the top of the first section when the held part came first", () => {
    held.words = { heldPart: LINE };
    render(<LessonPlayer lesson={lessonWith([{ after: null }])} plan={null} />);

    expect(before(screen.getByText(LINE), screen.getByText("Body of seg-1."))).toBe(
      true,
    );
  });

  it("is a quiet line: no alert, no status, no dialog, nothing to press", () => {
    held.words = { heldPart: LINE };
    render(<LessonPlayer lesson={lessonWith([{ after: null }])} plan={null} />);
    const line = screen.getByText(LINE);

    expect(line.closest("[role=alert],[role=status],[role=dialog],button,a")).toBeNull();
    expect(line).toHaveClass("text-nevo-near-black/68");
  });

  it("is drawn once, at its place, and not on the sections after", () => {
    held.words = { heldPart: LINE };
    render(<LessonPlayer lesson={lessonWith([{ after: "seg-1" }])} plan={null} />);
    next();
    next();

    expect(screen.getByText("Body of seg-3.")).toBeInTheDocument();
    expect(screen.queryByText(LINE)).toBeNull();
  });

  it("says nothing after the last section, where nothing is below", () => {
    held.words = { heldPart: LINE };
    render(<LessonPlayer lesson={lessonWith([{ after: "seg-3" }])} plan={null} />);
    expect(screen.queryByText(LINE)).toBeNull();
    next();
    expect(screen.queryByText(LINE)).toBeNull();
    next();

    expect(screen.getByText("Body of seg-3.")).toBeInTheDocument();
    expect(screen.queryByText(LINE)).toBeNull();
  });

  it("says nothing for a place it can't find in the lesson", () => {
    held.words = { heldPart: LINE };
    render(<LessonPlayer lesson={lessonWith([{ after: "seg-9" }])} plan={null} />);
    expect(screen.queryByText(LINE)).toBeNull();
    next();
    expect(screen.queryByText(LINE)).toBeNull();
    next();

    expect(screen.queryByText(LINE)).toBeNull();
  });

  it("says nothing on a lesson with nothing held", () => {
    held.words = { heldPart: LINE };
    render(<LessonPlayer lesson={lessonWith()} plan={null} />);

    expect(screen.queryByText(LINE)).toBeNull();
  });
});

describe("the self-harm message where the section would have been (M27 b)", () => {
  it("is held while nobody reads support@, and the general line doesn't stand in", () => {
    held.words = { heldPart: LINE };
    render(
      <LessonPlayer
        lesson={lessonWith([{ after: "seg-1", message: MESSAGE }])}
        plan={null}
      />,
    );
    next();

    expect(screen.getByText("Body of seg-2.")).toBeInTheDocument();
    expect(screen.queryByText(MESSAGE)).toBeNull();
    expect(screen.queryByText(LINE)).toBeNull();
  });

  it("sits at the top of the section after it, as written, then the address", () => {
    held.support = true;
    render(
      <LessonPlayer
        lesson={lessonWith([{ after: "seg-1", message: MESSAGE }])}
        plan={null}
      />,
    );
    expect(screen.queryByText(MESSAGE)).toBeNull();

    next();

    const message = screen.getByText(MESSAGE);
    const address = screen.getByRole("link", { name: "support@nevolearning.com" });
    expect(before(message, address)).toBe(true);
    expect(before(address, screen.getByText("Body of seg-2."))).toBe(true);
    expect(message.closest("[role=alert],[role=status],[role=dialog]")).toBeNull();
    expect(screen.queryByText(LINE)).toBeNull();
  });
});
