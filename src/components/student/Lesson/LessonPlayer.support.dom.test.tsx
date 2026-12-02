import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  within,
} from "@testing-library/react";
import { LessonPlayer } from "./LessonPlayer";
import { ADJUSTMENT_ACTIONS } from "@/lib/constants";
import type { AdaptationPlan, Lesson } from "@/lib/types";

/**
 * The support the engine offers mid-segment, as of design's and backend's
 * 1 Oct answers.
 *
 * - D29: the hint can be closed, with a control that says so.
 * - B20: the engine hears that a hint or a guided prompt was on screen.
 * - B19: a guided prompt can be answered - the option, never the words - and
 *   the answer route, not the player, puts it on the signal stream.
 * - Frame 38 (6 Oct) / B41: a separate Send, a write-in that sends its length,
 *   an empty Send that explains itself, and `asked_again`.
 * - 6 Oct: Send with no choice picked explains itself the same way, and
 *   SCRUM-241's self-opened ending goes back to the question.
 * - B12/D26: a picture that would not load is told to the engine.
 * - D25: the engine's density is spacing, set on the way into a segment.
 */

const { trackEvent, answer, runtime } = vi.hoisted(() => ({
  trackEvent: vi.fn(),
  answer: vi.fn(),
  runtime: {
    value: {
      offeredBreak: null,
      reason: null,
      forSegmentId: null,
      plan: null,
    } as {
      offeredBreak: null;
      reason: null;
      forSegmentId: string | null;
      plan: AdaptationPlan | null;
    },
  },
}));

vi.mock("@/hooks", () => ({
  useLesson: () => ({ setActiveLesson: vi.fn() }),
  useSignals: () => ({ trackEvent }),
}));
vi.mock("@/hooks/useRuntimeAdaptation", () => ({
  useRuntimeAdaptation: () => runtime.value,
}));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), back: vi.fn() }),
}));
vi.mock("@/hooks/useLessonProgress", () => ({
  useLessonProgress: () => ({
    sessionId: "33333333-3333-4333-8333-333333333333",
    report: vi.fn(),
  }),
}));
vi.mock("@/context/AccessibilityContext", () => ({
  useAccessibility: () => ({ textSize: "regular", reducedMotion: false }),
  TEXT_ZOOM: { regular: 1 },
}));
vi.mock("@/hooks/useScaffoldLevel", () => ({ useScaffoldLevel: () => null }));
vi.mock("@/hooks/useAssignmentNote", () => ({ useAssignmentNote: () => null }));
vi.mock("@/lib/auth/session", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/auth/session")>();
  return {
    ...actual,
    getSession: () => ({ userId: "44444444-4444-4444-8444-444444444444" }),
  };
});
vi.mock("@/lib/api/intelligence", async (importOriginal) => {
  const actual =
    await importOriginal<typeof import("@/lib/api/intelligence")>();
  return {
    ...actual,
    intelligenceApi: {
      ...actual.intelligenceApi,
      answerGuidedQuestion: answer,
    },
  };
});

const seg = (id: string, extra: Record<string, unknown> = {}) => ({
  id,
  modalities: ["text"],
  text: { heading: `Heading ${id}`, body: { default: `Body of ${id}.` } },
  ...extra,
});

const lesson = (...segments: ReturnType<typeof seg>[]): Lesson =>
  ({ id: "l-1", title: "Photosynthesis", segments }) as unknown as Lesson;

const TWO = lesson(seg("seg-1"), seg("seg-2"));

const HINT = "Start with where the light lands: the leaf.";

const sent = (type: string) =>
  trackEvent.mock.calls
    .filter(([t]) => t === type)
    .map(([, payload]) => payload as Record<string, unknown>);

const next = () =>
  fireEvent.click(screen.getByRole("button", { name: "Next" }));
const prev = () =>
  fireEvent.click(screen.getByRole("button", { name: "Previous" }));

beforeEach(() => {
  trackEvent.mockReset();
  answer.mockReset();
  answer.mockResolvedValue({ recorded: true, promptId: "p-1" });
  runtime.value = {
    offeredBreak: null,
    reason: null,
    forSegmentId: null,
    plan: null,
  };
});

afterEach(() => {
  cleanup();
});

// ── D29 ────────────────────────────────────────────────────────────────────

describe("the hint card, closed by the child", () => {
  const hinted = (): AdaptationPlan => ({
    lessonId: "l-1",
    segments: [],
    adjustment: ADJUSTMENT_ACTIONS.OFFER_HINT,
    hint: HINT,
  });

  it("has a labelled control, 44px and a pointer, not a faint X", () => {
    render(<LessonPlayer lesson={TWO} plan={hinted()} />);

    const close = screen.getByRole("button", { name: "Close hint" });
    expect(close.textContent).toBe("Close");
    expect(close.className).toMatch(/\bh-11\b/);
    expect(close.className).toMatch(/\bcursor-pointer\b/);
  });

  it("hides the hint for that segment, and keeps it hidden on a return", () => {
    const plan: AdaptationPlan = {
      lessonId: "l-1",
      segments: [
        {
          segmentId: "seg-1",
          startModality: "text",
          adjustment: "offer_hint",
          hint: HINT,
        },
      ],
    };
    render(<LessonPlayer lesson={TWO} plan={plan} />);

    fireEvent.click(screen.getByRole("button", { name: "Close hint" }));
    expect(screen.queryByText(HINT)).toBeNull();

    next();
    prev();

    expect(screen.queryByText(HINT)).toBeNull();
  });

  it("guides the forward chevron while the hint is on screen, and stops as it closes (L112 a)", () => {
    // The handoff's frustration behaviour: three glows, then rest - the
    // animation's own count, never a loop.
    render(<LessonPlayer lesson={TWO} plan={hinted()} />);
    expect(screen.getByText(HINT)).toBeInTheDocument();

    const nextChevron = screen.getByRole("button", { name: "Next" });
    expect(nextChevron.className.split(" ")).toContain("motion-safe:animate-nevo-glow-guide");

    fireEvent.click(screen.getByRole("button", { name: "Close hint" }));
    expect(nextChevron.className).not.toMatch(/glow/);
  });

  it("leaves the forward chevron still with no hint on screen", () => {
    render(<LessonPlayer lesson={TWO} plan={null} />);

    expect(screen.getByRole("button", { name: "Next" }).className).not.toMatch(/glow|animate/);
  });
});

// ── B20 ────────────────────────────────────────────────────────────────────

describe("hint_offered", () => {
  it("is sent once when the hint is on screen", () => {
    const { rerender } = render(
      <LessonPlayer
        lesson={TWO}
        plan={{
          lessonId: "l-1",
          segments: [],
          adjustment: "offer_hint",
          hint: HINT,
        }}
      />,
    );
    rerender(
      <LessonPlayer
        lesson={TWO}
        plan={{
          lessonId: "l-1",
          segments: [],
          adjustment: "offer_hint",
          hint: HINT,
        }}
      />,
    );

    expect(sent("hint_offered")).toEqual([{ segmentId: "seg-1" }]);
  });

  it("is not sent for an instruction with no hint to show", () => {
    render(
      <LessonPlayer
        lesson={TWO}
        plan={{ lessonId: "l-1", segments: [], adjustment: "offer_hint" }}
      />,
    );

    expect(sent("hint_offered")).toEqual([]);
  });

  it("is never paired with a hint_used the child did not do", () => {
    render(
      <LessonPlayer
        lesson={TWO}
        plan={{
          lessonId: "l-1",
          segments: [],
          adjustment: "offer_hint",
          hint: HINT,
        }}
      />,
    );
    fireEvent.click(screen.getByRole("button", { name: "Close hint" }));

    expect(sent("hint_used")).toEqual([]);
  });

  describe("when the card comes into view (B131)", () => {
    /*
     * "hint_offered fires when the hint becomes visible, not when the engine
     * response arrives." The card sits under the segment, so under a long one
     * it is below the fold until the child scrolls down to it.
     */
    type Report = (entries: Partial<IntersectionObserverEntry>[]) => void;
    let watchers: { report: Report; targets: Element[]; on: boolean }[];
    beforeEach(() => {
      watchers = [];
      vi.stubGlobal(
        "IntersectionObserver",
        class {
          w: (typeof watchers)[number];
          constructor(report: Report) {
            this.w = { report, targets: [], on: true };
            watchers.push(this.w);
          }
          observe(el: Element) {
            this.w.targets.push(el);
          }
          disconnect() {
            this.w.on = false;
          }
        },
      );
    });
    afterEach(() => {
      vi.unstubAllGlobals();
    });

    /** The live watch on the hint card reports it in view, or not. */
    const cardInView = (inView: boolean) => {
      const w = watchers.find(
        (x) => x.on && x.targets.some((t) => t.textContent?.includes(HINT)),
      );
      if (!w) return;
      act(() =>
        w.report([{ target: w.targets[0], isIntersecting: inView }]),
      );
    };
    const hinted = {
      lessonId: "l-1",
      segments: [],
      adjustment: "offer_hint",
      hint: HINT,
    } as AdaptationPlan;

    it("is not sent while the card is below the fold, and is once it shows", () => {
      render(<LessonPlayer lesson={TWO} plan={hinted} />);
      expect(screen.getByText(HINT)).toBeInTheDocument();
      expect(sent("hint_offered")).toEqual([]);

      cardInView(false);
      expect(sent("hint_offered")).toEqual([]);

      cardInView(true);
      cardInView(true);
      expect(sent("hint_offered")).toEqual([{ segmentId: "seg-1" }]);
    });

    it("is no hint used when the child moves on without ever seeing it", () => {
      render(<LessonPlayer lesson={TWO} plan={hinted} />);

      next();

      expect(sent("hint_offered")).toEqual([]);
      expect(sent("hint_used")).toEqual([]);
    });

    it("is a hint used when the child moves on after it showed", () => {
      render(<LessonPlayer lesson={TWO} plan={hinted} />);
      cardInView(true);

      next();

      expect(sent("hint_used")).toEqual([{ segmentId: "seg-1" }]);
    });
  });
});

// ── B19 / B20 ──────────────────────────────────────────────────────────────

describe("guided prompts", () => {
  const PROMPTS = [
    {
      id: "p-1",
      prompt: "Where does the plant get its energy?",
      options: ["The sun", "The soil"],
    },
    { id: "p-2", prompt: "What does the leaf do with it?" },
  ];
  const panel = (extra: Partial<AdaptationPlan> = {}): AdaptationPlan => ({
    lessonId: "l-1",
    segments: [],
    adjustment: ADJUSTMENT_ACTIONS.SHOW_SOCRATIC_PANEL,
    guidedPrompts: PROMPTS,
    ...extra,
  });
  const openPanel = () =>
    fireEvent.click(
      screen.getByRole("button", { name: "Which part is unclear?" }),
    );

  it("are shown instead of the bare questions when both arrive", () => {
    render(
      <LessonPlayer
        lesson={TWO}
        plan={panel({ guidedQuestions: ["A bare question?"] })}
        live
      />,
    );
    openPanel();

    expect(screen.getByText(PROMPTS[0].prompt)).toBeInTheDocument();
    expect(screen.queryByText("A bare question?")).toBeNull();
  });

  it("say they were shown, once each, when the panel opens", () => {
    render(<LessonPlayer lesson={TWO} plan={panel()} live />);
    expect(sent("guided_question_shown")).toEqual([]);

    openPanel();
    fireEvent.click(screen.getByRole("button", { name: "Close" }));
    openPanel();

    expect(sent("guided_question_shown")).toEqual([
      { segmentId: "seg-1", promptId: "p-1" },
      { segmentId: "seg-1", promptId: "p-2" },
    ]);
  });

  const choose = (option: string) =>
    fireEvent.click(screen.getByRole("radio", { name: option }));
  /** Send, and the server's reply (here, not marked) followed. */
  const send = async () => {
    fireEvent.click(screen.getByRole("button", { name: "Send" }));
    await act(async () => {});
  };
  const field = () =>
    screen.getByRole("textbox", {
      name: PROMPTS[1].prompt,
    }) as HTMLInputElement;

  it("send the option picked, and no words, to the answer route", async () => {
    render(<LessonPlayer lesson={TWO} plan={panel()} live />);
    openPanel();

    fireEvent.click(screen.getByRole("button", { name: PROMPTS[0].prompt }));
    choose("The sun");
    await send();
    await act(async () => {});

    expect(answer).toHaveBeenCalledTimes(1);
    expect(answer).toHaveBeenCalledWith({
      studentId: "44444444-4444-4444-8444-444444444444",
      sessionId: "33333333-3333-4333-8333-333333333333",
      promptId: "p-1",
      option: "The sun",
      outcome: "moved_on",
    });
    // The route puts the answer on the stream; sending it here as well
    // would be one reply read twice.
    expect(sent("guided_question_answered")).toEqual([]);
  });

  it("treat a pick as a choice, not an answer, until Send", async () => {
    // Frame 38: "Picking isn't answering." A change of mind before Send is
    // just a change, so only the last choice is sent, and only once.
    render(<LessonPlayer lesson={TWO} plan={panel()} live />);
    openPanel();
    fireEvent.click(screen.getByRole("button", { name: PROMPTS[0].prompt }));

    choose("The soil");
    expect(answer).not.toHaveBeenCalled();
    expect(screen.getByRole("radio", { name: "The soil" })).toHaveAttribute(
      "aria-checked",
      "true",
    );

    choose("The sun");
    expect(screen.getByRole("radio", { name: "The soil" })).toHaveAttribute(
      "aria-checked",
      "false",
    );
    await send();

    expect(answer).toHaveBeenCalledTimes(1);
    expect(answer.mock.calls[0][0]).toMatchObject({ option: "The sun" });
  });

  it("keep Send pressable before anything is picked, and say why nothing went", async () => {
    // Design, 6 Oct: "exactly as the empty written answer does".
    render(<LessonPlayer lesson={TWO} plan={panel()} live />);
    openPanel();
    fireEvent.click(screen.getByRole("button", { name: PROMPTS[0].prompt }));

    expect(screen.getByRole("button", { name: "Send" })).not.toBeDisabled();
    await send();

    expect(answer).not.toHaveBeenCalled();
    expect(screen.getByRole("status")).toHaveTextContent(
      "Pick one first, then Send.",
    );

    // Picking takes the note away, and Send then sends the pick.
    choose("The sun");
    expect(screen.queryByText("Pick one first, then Send.")).toBeNull();
    await send();
    expect(answer).toHaveBeenCalledTimes(1);
  });

  it("send how much was written to a prompt without options, never the words", async () => {
    render(<LessonPlayer lesson={TWO} plan={panel()} live />);
    openPanel();
    fireEvent.click(screen.getByRole("button", { name: PROMPTS[1].prompt }));

    fireEvent.change(field(), {
      target: { value: "  It catches the light  " },
    });
    await send();

    expect(answer).toHaveBeenCalledTimes(1);
    const body = answer.mock.calls[0][0] as Record<string, unknown>;
    expect(body).toMatchObject({
      promptId: "p-2",
      responseLength: "It catches the light".length,
      outcome: "moved_on",
    });
    expect(body).not.toHaveProperty("option");
    // The words stay where they were typed.
    expect(JSON.stringify(body)).not.toMatch(/catches|light/);
  });

  it("type through the Nevo keyboard, docked inside the panel", () => {
    render(<LessonPlayer lesson={TWO} plan={panel()} live />);
    openPanel();
    fireEvent.click(screen.getByRole("button", { name: PROMPTS[1].prompt }));

    const keyboard = screen.getByRole("group", { name: "On-screen keyboard" });
    // Shift is armed for the first letter only.
    fireEvent.click(within(keyboard).getByRole("button", { name: "H" }));
    fireEvent.click(within(keyboard).getByRole("button", { name: "i" }));

    expect(field().value).toBe("Hi");
    expect(field()).toHaveAttribute("inputmode", "none");
  });

  it("keep Send pressable on an empty field, and say why nothing went", async () => {
    render(<LessonPlayer lesson={TWO} plan={panel()} live />);
    openPanel();
    fireEvent.click(screen.getByRole("button", { name: PROMPTS[1].prompt }));

    expect(screen.getByRole("button", { name: "Send" })).not.toBeDisabled();
    fireEvent.change(field(), { target: { value: "   " } });
    await send();

    expect(answer).not.toHaveBeenCalled();
    expect(screen.getByRole("status")).toHaveTextContent(
      "Type a little first, then Send.",
    );

    // Typing takes the note away again.
    fireEvent.change(field(), { target: { value: "It" } });
    expect(screen.queryByText("Type a little first, then Send.")).toBeNull();
  });

  it("say the same question was asked again when the child goes back to it", async () => {
    // B41: `asked_again` when the child asks the same guided question again
    // rather than moving on.
    render(<LessonPlayer lesson={TWO} plan={panel()} live />);
    openPanel();
    const prompt = () =>
      screen.getByRole("button", { name: PROMPTS[0].prompt });

    fireEvent.click(prompt());
    choose("The soil");
    await send();
    fireEvent.click(prompt());
    choose("The sun");
    await send();

    expect(answer.mock.calls.map(([body]) => body.outcome)).toEqual([
      "moved_on",
      "asked_again",
    ]);
    expect(answer.mock.calls[1][0]).toMatchObject({ option: "The sun" });
  });

  it("do not call an answered prompt abandoned when it is opened and left", async () => {
    render(<LessonPlayer lesson={TWO} plan={panel()} live />);
    openPanel();
    fireEvent.click(screen.getByRole("button", { name: PROMPTS[0].prompt }));
    choose("The sun");
    await send();
    fireEvent.click(screen.getByRole("button", { name: PROMPTS[0].prompt }));

    fireEvent.click(screen.getByRole("button", { name: "Close" }));

    expect(answer.mock.calls.map(([body]) => body.outcome)).toEqual([
      "moved_on",
    ]);
  });

  it("say a prompt was left when the panel closes on it unanswered", () => {
    render(<LessonPlayer lesson={TWO} plan={panel()} live />);
    openPanel();
    fireEvent.click(screen.getByRole("button", { name: PROMPTS[0].prompt }));
    // Picked but never sent is not an answer.
    choose("The sun");

    fireEvent.click(screen.getByRole("button", { name: "Close" }));

    expect(answer).toHaveBeenCalledTimes(1);
    expect(answer.mock.calls[0][0]).toMatchObject({
      promptId: "p-1",
      outcome: "abandoned",
    });
    expect(answer.mock.calls[0][0]).not.toHaveProperty("option");
  });

  it("say nothing about a prompt the child never opened", () => {
    render(<LessonPlayer lesson={TWO} plan={panel()} live />);
    openPanel();

    fireEvent.click(screen.getByRole("button", { name: "Close" }));

    expect(answer).not.toHaveBeenCalled();
  });

  it("leave a bare question, with no id to answer, as a question", () => {
    render(
      <LessonPlayer
        lesson={TWO}
        plan={panel({
          guidedPrompts: undefined,
          guidedQuestions: ["Why green?"],
        })}
        live
      />,
    );
    openPanel();

    expect(screen.queryByRole("button", { name: "Why green?" })).toBeNull();
    expect(screen.getByText("Why green?")).toBeInTheDocument();
    expect(document.querySelector("textarea, input")).toBeNull();
  });

  it("send nothing from a demo lesson", async () => {
    render(<LessonPlayer lesson={TWO} plan={panel()} />);
    openPanel();
    fireEvent.click(screen.getByRole("button", { name: PROMPTS[0].prompt }));
    choose("The sun");
    await send();

    expect(answer).not.toHaveBeenCalled();
  });

  describe("the ending, for a child who opened the panel (SCRUM-241)", () => {
    const CHECKED = lesson(
      seg("seg-1", {
        quickCheck: {
          question: "What does a leaf catch?",
          options: [
            { id: "a", label: "Light" },
            { id: "b", label: "Soil" },
          ],
          correctId: "a",
          correctNote: "Yes.",
          recoveryNote: "Not quite. Let's look again.",
        },
      }),
      seg("seg-2"),
    );
    const ENDING = "Want to try the question again now?";
    const answerFirst = async () => {
      fireEvent.click(screen.getByRole("button", { name: PROMPTS[0].prompt }));
      choose("The sun");
      await send();
    };
    const answerSecond = async () => {
      fireEvent.click(screen.getByRole("button", { name: PROMPTS[1].prompt }));
      fireEvent.change(field(), { target: { value: "It catches it" } });
      await send();
    };

    it("offers the way back to the question once every prompt is answered", async () => {
      render(<LessonPlayer lesson={CHECKED} plan={panel()} live />);
      openPanel();
      await answerFirst();
      expect(screen.queryByText(ENDING)).toBeNull();

      await answerSecond();

      expect(screen.getByRole("status")).toHaveTextContent(ENDING);
      // Not the hand-off's ending, and no verdict nothing marked. Keep going
      // stays beside it, there from the panel's opening (SCRUM-275).
      expect(screen.queryByText("Let's keep going.")).toBeNull();
      expect(screen.getByRole("button", { name: "Keep going" })).toBeEnabled();
      expect(screen.queryByText(/got it/i)).toBeNull();

      fireEvent.click(screen.getByRole("button", { name: "Try again" }));

      // Back to the question: the check, with the panel put away.
      expect(screen.getByRole("dialog")).toHaveTextContent(
        "What does a leaf catch?",
      );
      expect(screen.queryByText(ENDING)).toBeNull();
    });

    it("has no way back where there is no question to go back to", async () => {
      render(<LessonPlayer lesson={TWO} plan={panel()} live />);
      openPanel();
      await answerFirst();
      await answerSecond();

      expect(screen.queryByText(ENDING)).toBeNull();
      expect(screen.queryByRole("button", { name: "Try again" })).toBeNull();
    });
  });
});

// ── B12 ────────────────────────────────────────────────────────────────────

describe("a picture that would not load", () => {
  it("is sent as media_load_failed, in the contract's three fields", () => {
    const pictured = lesson(
      seg("seg-1", {
        modalities: ["visual"],
        text: undefined,
        visual: {
          heading: "The leaf",
          illustration: { src: "https://cdn.example/leaf.png", alt: "A leaf" },
        },
      }),
    );
    render(<LessonPlayer lesson={pictured} plan={null} />);

    fireEvent.error(screen.getByRole("img", { name: "A leaf" }));

    expect(sent("media_load_failed")).toEqual([
      { segmentId: "seg-1", channel: "image", reason: "load_error" },
    ]);
  });
});

// ── D25 ────────────────────────────────────────────────────────────────────

describe("the engine's density level", () => {
  const group = () => screen.getByRole("group", { name: /^Part \d+ of \d+$/ });
  const spaced = (densityLevel: "low" | "high"): AdaptationPlan => ({
    lessonId: "l-1",
    segments: [
      { segmentId: "seg-1", startModality: "text", densityLevel },
      { segmentId: "seg-2", startModality: "text" },
    ],
  });

  it("is spacing on the segment, and never words", () => {
    render(<LessonPlayer lesson={TWO} plan={spaced("low")} />);

    expect(group().className).toMatch(/\[&_article>\*\+\*\]:mt-8/);
    expect(document.body.textContent).not.toMatch(/\b(low|density)\b/i);
  });

  it("is the segment as drawn when the engine gave none", () => {
    render(<LessonPlayer lesson={TWO} plan={spaced("high")} />);

    next();

    expect(group().className).not.toMatch(/article/);
  });

  it("waits for the next segment rather than shifting under the child", () => {
    const { rerender } = render(<LessonPlayer lesson={TWO} plan={null} live />);
    expect(group().className).not.toMatch(/article/);

    // The mid-lesson answer lands after the segment has drawn.
    runtime.value = {
      ...runtime.value,
      forSegmentId: "seg-1",
      plan: {
        lessonId: "l-1",
        segments: [
          { segmentId: "seg-1", startModality: "text", densityLevel: "low" },
          { segmentId: "seg-2", startModality: "text", densityLevel: "high" },
        ],
      },
    };
    rerender(<LessonPlayer lesson={TWO} plan={null} live />);
    expect(group().className).not.toMatch(/article/);

    next();

    expect(group().className).toMatch(/\[&_article>\*\+\*\]:mt-3/);
  });
});
