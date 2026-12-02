import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { CalculationSolver, type StepGiven } from "./CalculationSolver";
import { calculationFromVariant } from "@/lib/lessons/fromContent";
import type { CalculationVariant } from "@/lib/api/variants";
import type { Verdict, VerdictReply } from "@/lib/lessons/verdict";
import type { CalculationSegment } from "@/lib/types";

/**
 * S50 (b) (Hub, 2 Dec): D149c's working card for the layouts whose working a
 * step carries - equation and formula. The problem's notation, each accepted
 * step's line, the dashed place the asked step's answer goes, and the line
 * just accepted tinted. The same drawing waiting and after a miss, with the
 * typed answer kept and the hint open (L112 b). Table, vertical and grid keep
 * today's drawing until the server sends what their working needs (S78).
 */

afterEach(cleanup);

const HINT_1 = "Whatever you take off one side comes off the other as well.";
const HINT_2 = "Half of 8.";

const choiceStep = (layout: unknown) => ({
  stepId: "s1",
  stepNumber: 1,
  prompt: "Take 3 from both sides. What is left?",
  expectedInput: "selection",
  input: "choice",
  options: [
    { value: "2x = 8", label: "2x = 8" },
    { value: "2x = 14", label: "2x = 14" },
  ],
  answer: "2x = 8",
  targets: [],
  hint: HINT_1,
  confirmationText: "Three off each side keeps it balanced.",
  visualUpdate: "Show the difference.",
  assembles: "2x = 8",
  equationState: "2x = 8",
  // The parser's one token: the answer, kept back until accepted (B127).
  equationTokens: [{ id: "s1-result", text: "2x = 8", hiddenUntilAccepted: true }],
  resultTargetId: "s1-result",
  unit: null,
  narrationAudio: null,
  layout,
});

const numberStep = (layout: unknown, extra: Record<string, unknown> = {}) => ({
  stepId: "s2",
  stepNumber: 2,
  prompt: "Now divide both sides by 2. What is x?",
  expectedInput: "numeric",
  input: "number",
  options: [],
  answer: "4",
  targets: [],
  hint: HINT_2,
  confirmationText: "",
  visualUpdate: "Show the answer.",
  assembles: "x = 4",
  equationState: "x = 4",
  equationTokens: [{ id: "s2-result", text: "4", hiddenUntilAccepted: true }],
  resultTargetId: "s2-result",
  unit: null,
  narrationAudio: null,
  layout,
  ...extra,
});

const build = (steps: unknown[]): CalculationSegment => {
  const built = calculationFromVariant({
    type: "co_construction",
    conceptId: "c-1",
    fullEquation: "x = 4",
    expression: "2x + 3 = 11",
    answer: "4",
    steps,
    completionStatement: "So x is 4.",
  } as unknown as CalculationVariant);
  if (!built) throw new Error("the fixture did not build");
  return built;
};

const show = (
  steps: unknown[],
  mark: (given: StepGiven) => VerdictReply | undefined = () => true,
) => {
  const props = {
    onSolved: vi.fn(),
    onStepGiven: vi.fn((given: StepGiven) => mark(given)),
  };
  render(<CalculationSolver calculation={build(steps)} {...props} />);
  return props;
};

const card = () => document.querySelector<HTMLElement>("[data-working]");
const places = () => card()?.querySelectorAll("[data-working-place]") ?? [];
const latest = () => card()?.querySelector("[data-latest]")?.textContent ?? null;

const pick = (label: string) => {
  fireEvent.click(screen.getByRole("button", { name: label }));
  fireEvent.click(screen.getByRole("button", { name: "Check my answer" }));
};
const type = (typed: string) => {
  fireEvent.change(screen.getByRole("textbox"), { target: { value: typed } });
  fireEvent.click(screen.getByRole("button", { name: "Check my answer" }));
};

describe("the working card (S50, D149c)", () => {
  it("reads each step's layout as the server sent it, and drops one it does not know", () => {
    const built = build([choiceStep("equation"), numberStep("sideways")]);
    expect(built.steps[0].layout).toBe("equation");
    expect(built.steps[1].layout).toBeUndefined();
    expect(build([choiceStep(null)]).steps[0].layout).toBeUndefined();
  });

  it("draws the problem and the place the asked step's answer goes, in the equation line's place", () => {
    show([choiceStep("equation"), numberStep("equation")]);

    const working = card()!;
    expect(working).toHaveAttribute("data-working", "equation");
    expect(within(working).getByText("Your working")).toBeInTheDocument();
    expect(within(working).getByText("2x + 3 = 11")).toBeInTheDocument();
    // The one-token kind is the place alone - never the answer it holds.
    expect(places()).toHaveLength(1);
    expect(working.textContent).not.toContain("2x = 8");
    // The line still to come is not drawn: it carries its answer.
    expect(working.textContent).not.toContain("x = 4");
    // Nothing reached for the 17a equation line beside it.
    expect(document.querySelector(".sm\\:text-\\[40px\\]")).toBeNull();
  });

  it("is the same drawing after a miss, with the hint open", () => {
    show([choiceStep("equation"), numberStep("equation")], () => false);
    const before = card()!.innerHTML;

    pick("2x = 14");

    expect(card()!.innerHTML).toBe(before);
    expect(screen.getByText(HINT_1)).toBeInTheDocument();
  });

  it("keeps a wrong typed answer in its field, the card unmoved", () => {
    const marks: Verdict[] = [true, false];
    show([choiceStep("equation"), numberStep("equation")], () => marks.shift() ?? true);
    pick("2x = 8");
    fireEvent.click(screen.getByRole("button", { name: "Next step" }));
    const before = card()!.innerHTML;

    type("5");

    expect(screen.getByRole("textbox")).toHaveValue("5");
    expect(card()!.innerHTML).toBe(before);
    expect(screen.getByText(HINT_2)).toBeInTheDocument();
  });

  it("puts a step's line under the problem once it is accepted, tinted", () => {
    show([choiceStep("equation"), numberStep("equation")]);

    pick("2x = 8");

    expect(latest()).toBe("2x = 8");
    expect(places()).toHaveLength(0);
  });

  it("keeps the line just found tinted while the next step is asked, and opens its place", () => {
    show([choiceStep("equation"), numberStep("equation")]);
    pick("2x = 8");

    fireEvent.click(screen.getByRole("button", { name: "Next step" }));

    const working = card()!;
    expect(within(working).getByText("2x + 3 = 11")).toBeInTheDocument();
    expect(latest()).toBe("2x = 8");
    expect(places()).toHaveLength(1);
    expect(working.textContent).not.toContain("x = 4");
  });

  it("holds every line once the solve is done, the last one tinted", () => {
    show([choiceStep("equation"), numberStep("equation")]);
    pick("2x = 8");
    fireEvent.click(screen.getByRole("button", { name: "Next step" }));

    type("4");

    const lines = [...card()!.querySelectorAll("[aria-live] > div")].map((d) => d.textContent);
    expect(lines).toEqual(["2x + 3 = 11", "2x = 8", "x = 4"]);
    expect(latest()).toBe("x = 4");
    expect(places()).toHaveLength(0);
  });

  it("draws tokens that carry a line, the answer's place held", () => {
    show([
      numberStep("equation", {
        stepId: "s1",
        equationTokens: [
          { id: "x", text: "x" },
          { id: "eq", text: "=" },
          { id: "s1-result", text: "4", hiddenUntilAccepted: true },
        ],
        resultTargetId: "s1-result",
      }),
    ]);

    const asked = card()!.querySelector("[aria-live]")!.lastElementChild!;
    expect(asked.textContent).toBe("x = ?");
    expect(places()).toHaveLength(1);
  });

  it("sets a formula's lines in the frame's formula type", () => {
    show([choiceStep("formula"), numberStep("formula")]);

    expect(card()).toHaveAttribute("data-working", "formula");
    expect(card()!.querySelector("[aria-live]")).toHaveClass("text-[17px]");
    expect(places()[0]).toHaveClass("min-w-[100px]");
  });

  it.each(["table", "vertical", "grid", null])(
    "leaves a %s step's drawing as it was - its working is not carried yet (S78)",
    (layout) => {
      show([choiceStep(layout), numberStep(layout)]);

      expect(card()).toBeNull();
      expect(screen.queryByText("Your working")).toBeNull();
    },
  );
});
