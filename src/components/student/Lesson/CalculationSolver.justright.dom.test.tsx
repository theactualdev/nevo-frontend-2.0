import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { CalculationSolver } from "./CalculationSolver";
import { calculationFromVariant } from "@/lib/lessons/fromContent";
import type { CalculationVariant } from "@/lib/api/variants";
import type { CalculationSegment } from "@/lib/types";

/**
 * D149C'S "JUST RIGHT" ON EVERY NUMBER STEP (Lydia, 8 Dec, L138, her §26, by
 * her L117 reasoning: a right answer is said the same way everywhere).
 *
 * A right choice already waited for the child: the pick in its navy card,
 * ticked, the step's confirmation line, and "Next step" (17b step 1). A right
 * number went straight on to the next step. Now a right number is said the
 * same way: the number in the same ticked card, the step's line, and "Next
 * step" - on every layout, not only the table, vertical and grid D149c draws
 * it on. One tap more per number step, which she accepted.
 *
 * The same rule as a choice, too, where the step has nothing to say: the line
 * is the server's `confirmationText`, and a step with none goes straight on,
 * as a choice with none does. And the last step waits for nothing: the
 * solution assembles.
 */

afterEach(cleanup);

const number = (over: Record<string, unknown> = {}) => ({
  stepId: "s1",
  stepNumber: 1,
  prompt: "What is 3 + 4?",
  expectedInput: "numeric",
  input: "number",
  options: [],
  answer: "7",
  targets: [],
  hint: "Count on from 3.",
  confirmationText: "3 and 4 make 7.",
  visualUpdate: "",
  assembles: "3 + 4 = 7",
  equationState: "3 + 4 = 7",
  unit: null,
  narrationAudio: null,
  ...over,
});

const SECOND = number({
  stepId: "s2",
  stepNumber: 2,
  prompt: "What is 7 + 2?",
  answer: "9",
  confirmationText: "7 and 2 make 9.",
  assembles: "3 + 4 + 2 = 9",
  equationState: "3 + 4 + 2 = 9",
});

const build = (steps: unknown[]): CalculationSegment => {
  const calc = calculationFromVariant({
    type: "co_construction",
    conceptId: "c-1",
    fullEquation: "3 + 4 + 2 = 9",
    expression: "3 + 4 + 2 = ?",
    answer: "9",
    steps,
    completionStatement: "Add two numbers at a time.",
  } as unknown as CalculationVariant);
  if (!calc) throw new Error("the fixture did not build");
  return calc;
};

const show = (calc: CalculationSegment) => {
  const onSolved = vi.fn();
  render(
    <CalculationSolver
      calculation={calc}
      reading={false}
      onSolved={onSolved}
      onStepAnswered={vi.fn()}
      onPiecePlaced={vi.fn()}
      onHintOpened={vi.fn()}
      onAct={vi.fn()}
    />,
  );
  return { onSolved };
};

const typeAndCheck = (value: string) => {
  fireEvent.change(screen.getByRole("textbox"), { target: { value } });
  fireEvent.click(screen.getByRole("button", { name: "Check my answer" }));
};
const nextStep = () => screen.queryByRole("button", { name: "Next step" });

describe("a right number, before the last step", () => {
  it("waits on the number ticked, the step's line and Next step", () => {
    show(build([number(), SECOND]));

    typeAndCheck("7");

    // The number in the ticked card, where the field was. (The equation's
    // own 7 is elsewhere: the card is the one with the navy border.)
    const card = screen
      .getAllByText("7")
      .map((el) => el.closest(".border-nevo-navy"))
      .find((el) => el !== null);
    expect(card).toBeDefined();
    expect(card!.querySelector("svg")).not.toBeNull();
    expect(screen.queryByRole("textbox")).toBeNull();
    // The step's own line, and the way on.
    expect(screen.getByText("3 and 4 make 7.")).toBeInTheDocument();
    expect(nextStep()).toBeInTheDocument();
    // The next step is not asked yet.
    expect(screen.queryByText("What is 7 + 2?")).toBeNull();
  });

  it("asks the next step on Next step, with an empty field", () => {
    show(build([number(), SECOND]));
    typeAndCheck("7");

    fireEvent.click(nextStep()!);

    expect(screen.getByText("What is 7 + 2?")).toBeInTheDocument();
    expect(screen.getByRole("textbox")).toHaveValue("");
    expect(screen.queryByText("3 and 4 make 7.")).toBeNull();
  });

  it("keeps the step's unit beside the number, as the field had it", () => {
    show(build([number({ unit: "naira" }), SECOND]));

    typeAndCheck("7");

    expect(screen.getByText("naira")).toBeInTheDocument();
    expect(nextStep()).toBeInTheDocument();
  });

  it("goes straight on where the step has no line, as a choice with none does", () => {
    show(build([number({ confirmationText: "" }), SECOND]));

    typeAndCheck("7");

    expect(nextStep()).toBeNull();
    expect(screen.getByText("What is 7 + 2?")).toBeInTheDocument();
  });
});

describe("what does not change", () => {
  it("says nothing of a miss: the field stays, with no tick and no Next step", () => {
    show(build([number(), SECOND]));

    typeAndCheck("8");

    expect(screen.getByRole("textbox")).toBeInTheDocument();
    expect(screen.queryByText("3 and 4 make 7.")).toBeNull();
    expect(nextStep()).toBeNull();
  });

  it("waits for nothing on the last step: the solution assembles", () => {
    const { onSolved } = show(build([number(), SECOND]));
    typeAndCheck("7");
    fireEvent.click(nextStep()!);

    typeAndCheck("9");

    expect(nextStep()).toBeNull();
    expect(screen.queryByText("7 and 2 make 9.")).toBeNull();
    expect(screen.getByText("Add two numbers at a time.")).toBeInTheDocument();
    expect(onSolved).toHaveBeenCalledTimes(1);
  });
});
