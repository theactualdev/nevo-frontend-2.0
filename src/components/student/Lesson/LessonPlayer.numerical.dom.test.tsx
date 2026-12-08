import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { LessonPlayer } from "./LessonPlayer";
import { CalculationSolver } from "./CalculationSolver";
import { QuantitiesOn } from "./Quantities";
import { calculationFromVariant, lessonFromContent } from "@/lib/lessons/fromContent";
import type { CalculationVariant } from "@/lib/api/variants";
import type {
  LessonDetailResponse,
  LessonSegment as ContentSegment,
} from "@/lib/api/lessons";
import type { AdaptationPlan } from "@/lib/types";

/**
 * THE NUMERICAL ACCOMMODATION, DRAWN (Lydia, 8 Dec, L135 a, her §25): dots
 * just before each small number, "a quantity before the numeral", wherever
 * it appears - from the numbers the server marks in a section's text and in
 * check and step prompts (S47). The frame's dot until design confirms its
 * size and colour. Before this, the accommodation changed nothing.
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

const BODY = "Ada has 3 apples and buys 12 more, then 1,500 grams.";
const NUMERALS = [
  { value: 3, text: "3", start: 8, end: 9, quantifiable: true },
  { value: 12, text: "12", start: 26, end: 28, quantifiable: true },
  { value: 1500, text: "1,500", start: 40, end: 45, quantifiable: false },
];
const SHORT = "Ada buys 12 more apples.";

const segment = (over: Partial<ContentSegment>): ContentSegment =>
  ({
    id: "seg-1",
    segmentKey: "s",
    sequenceOrder: 1,
    contentType: "explanatory_text",
    title: "Counting",
    body: BODY,
    availableModalities: ["text"],
    comprehensionCheckpoints: [],
    textVariant: { body: BODY },
    visualVariant: null,
    audioVariant: null,
    interactiveVariant: null,
    calculationVariant: null,
    depthVariants: null,
    needsReview: false,
    reviewReasons: [],
    numerals: NUMERALS,
    ...over,
  }) as unknown as ContentSegment;

const lessonOf = (...segments: ContentSegment[]) =>
  lessonFromContent({
    id: "lesson-1",
    title: "Counting",
    confirmationSummary: null,
    segments,
  } as unknown as LessonDetailResponse)!;

const plan = (numerical: boolean): AdaptationPlan => ({
  lessonId: "lesson-1",
  segments: [],
  ...(numerical ? { accommodations: { numerical: true } } : {}),
});

const dots = (n: number) => document.querySelector(`[data-quantity="${n}"]`);

afterEach(() => cleanup());

describe("in a section's text", () => {
  it("draws the server's count of dots just before each small number", () => {
    render(<LessonPlayer lesson={lessonOf(segment({}))} plan={plan(true)} />);

    const three = dots(3)!;
    expect(three.children).toHaveLength(3);
    expect(three).toHaveAttribute("aria-hidden", "true");
    // Just before the numeral: the text after the dots starts with it.
    expect(three.nextSibling?.textContent?.startsWith("3 apples")).toBe(true);
    expect(dots(12)!.children).toHaveLength(12);
    // The sentence reads as it did, numbers and all.
    expect(screen.getByText(/Ada has/).textContent).toBe(BODY);
  });

  it("draws none for a number the server says is too large to draw", () => {
    render(<LessonPlayer lesson={lessonOf(segment({}))} plan={plan(true)} />);

    expect(dots(1500)).toBeNull();
    expect(document.querySelectorAll("[data-quantity]")).toHaveLength(2);
  });

  it("draws none without the accommodation", () => {
    render(<LessonPlayer lesson={lessonOf(segment({}))} plan={plan(false)} />);

    expect(document.querySelector("[data-quantity]")).toBeNull();
    expect(screen.getByText(BODY)).toBeInTheDocument();
  });

  it("draws them in the server's chunks, where the body is read as chunks", () => {
    const chunked = segment({
      readingChunks: [
        { id: "c1", sequenceOrder: 1, text: "Ada has 3 apples", startOffset: 0, endOffset: 16 },
        {
          id: "c2",
          sequenceOrder: 2,
          text: "and buys 12 more, then 1,500 grams.",
          startOffset: 17,
          endOffset: 52,
        },
      ],
    } as Partial<ContentSegment>);
    render(<LessonPlayer lesson={lessonOf(chunked)} plan={plan(true)} />);

    expect(dots(3)).not.toBeNull();
    expect(dots(12)).not.toBeNull();
  });

  it("draws none in a rewrite, where the server marked nothing", () => {
    const reshaped = segment({
      depthVariants: { simplified: { body: SHORT } },
    } as Partial<ContentSegment>);
    render(<LessonPlayer lesson={lessonOf(reshaped)} plan={plan(true)} />);

    fireEvent.click(screen.getByRole("button", { name: "Simplify" }));

    expect(screen.getByText(SHORT)).toBeInTheDocument();
    expect(document.querySelector("[data-quantity]")).toBeNull();
  });
});

describe("in a check's question", () => {
  it("draws them before the question's own small numbers", () => {
    const checked = segment({
      comprehensionCheckpoints: [
        {
          id: "q1",
          conceptId: null,
          conceptName: null,
          prompt: "What is 4 + 5?",
          numerals: [
            { value: 4, text: "4", start: 8, end: 9, quantifiable: true },
            { value: 5, text: "5", start: 12, end: 13, quantifiable: true },
          ],
          answerType: "single_choice",
          options: [
            { value: "9", label: "9" },
            { value: "8", label: "8" },
          ],
          answerKey: "9",
          explanation: null,
        },
      ],
    } as unknown as Partial<ContentSegment>);
    render(<LessonPlayer lesson={lessonOf(checked)} plan={plan(true)} />);

    fireEvent.click(screen.getByRole("button", { name: /next/i }));

    expect(screen.getByRole("dialog")).toBeInTheDocument();
    expect(dots(4)!.children).toHaveLength(4);
    expect(dots(5)!.children).toHaveLength(5);
  });
});

describe("in a calculation step's prompt", () => {
  const calc = calculationFromVariant({
    type: "co_construction",
    conceptId: "c-1",
    fullEquation: "3 + 4 = 7",
    expression: "3 + 4 = ?",
    answer: "7",
    steps: [
      {
        stepId: "s1",
        stepNumber: 1,
        prompt: "What is 3 + 4?",
        numerals: [
          { value: 3, text: "3", start: 8, end: 9, quantifiable: true },
          { value: 4, text: "4", start: 12, end: 13, quantifiable: true },
        ],
        expectedInput: "numeric",
        input: "number",
        options: [],
        answer: "7",
        targets: [],
        hint: "",
        confirmationText: "",
        visualUpdate: "",
        assembles: "3 + 4 = 7",
        equationState: "3 + 4 = 7",
        unit: null,
        narrationAudio: null,
      },
    ],
    completionStatement: "",
  } as unknown as CalculationVariant)!;

  const show = (on: boolean) =>
    render(
      <QuantitiesOn.Provider value={on}>
        <CalculationSolver
          calculation={calc}
          reading={false}
          onSolved={vi.fn()}
          onStepAnswered={vi.fn()}
          onPiecePlaced={vi.fn()}
          onHintOpened={vi.fn()}
          onAct={vi.fn()}
        />
      </QuantitiesOn.Provider>,
    );

  it("draws them before the prompt's small numbers", () => {
    show(true);

    expect(dots(3)!.children).toHaveLength(3);
    expect(dots(4)!.children).toHaveLength(4);
  });

  it("draws none without the accommodation", () => {
    show(false);

    expect(document.querySelector("[data-quantity]")).toBeNull();
  });
});
