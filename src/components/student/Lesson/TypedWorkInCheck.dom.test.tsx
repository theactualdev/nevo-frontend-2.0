import { afterEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import type { TypedPaperWorkResponse } from "@/lib/api/paperWork";
import { MARK_WAIT_LINE, SEND_AGAIN, SLOW_MARK_MS } from "@/lib/lessons/verdict";
import { TYPED_COPY, TypedWorkInCheck } from "./TypedWorkInCheck";

/**
 * TYPED FROM THE CHECK (Lydia, 1 Dec, L103; her words, 28 Nov, L94): one box
 * per guided step, "Check", and the server's word on it - the match passing
 * the check only where the server says so (S38, `countsAsCheckPass`).
 */

const STEPS = [
  { id: "st-1", prompt: "What is the bottom number?" },
  { id: "st-2", prompt: "What do you add?" },
];

const reply = (over: Partial<TypedPaperWorkResponse> = {}): TypedPaperWorkResponse => ({
  evidenceId: "ev-1",
  status: "matched",
  marks: [],
  recordedAt: "2026-12-01T10:00:00Z",
  ...over,
});

const mount = (submit = vi.fn().mockResolvedValue(reply({ countsAsCheckPass: true }))) => {
  const props = {
    onPassed: vi.fn(),
    onBackToOptions: vi.fn(),
    onContinue: vi.fn(),
  };
  render(
    <TypedWorkInCheck
      steps={STEPS}
      instruction="You can work this out on paper, then type each step in below."
      typed={{ submit, onPassed: props.onPassed }}
      onBackToOptions={props.onBackToOptions}
      onContinue={props.onContinue}
    />,
  );
  return { submit, ...props };
};

const box = (prompt: string) => screen.getByRole("textbox", { name: prompt });
const fill = () => {
  fireEvent.change(box(STEPS[0].prompt), { target: { value: " 4 " } });
  fireEvent.change(box(STEPS[1].prompt), { target: { value: "3/4" } });
};
const check = async () => {
  await act(async () => {
    fireEvent.click(screen.getByRole("button", { name: "Check" }));
  });
};

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe("the boxes", () => {
  it("are one per step, named by its prompt, under the server's own instruction", () => {
    mount();

    expect(
      screen.getByText("You can work this out on paper, then type each step in below."),
    ).toBeInTheDocument();
    expect(box(STEPS[0].prompt)).toBeInTheDocument();
    expect(box(STEPS[1].prompt)).toBeInTheDocument();
  });

  it("send nothing until every step has something in it, then every step in order", async () => {
    const { submit } = mount();

    fireEvent.change(box(STEPS[0].prompt), { target: { value: "4" } });
    expect(screen.getByRole("button", { name: "Check" })).toBeDisabled();
    fireEvent.change(box(STEPS[1].prompt), { target: { value: "3/4" } });
    await check();

    expect(submit).toHaveBeenCalledExactlyOnceWith(
      [
        { stepId: "st-1", answer: "4" },
        { stepId: "st-2", answer: "3/4" },
      ],
      expect.any(String),
    );
  });
});

describe("the match", () => {
  it("passes the check and says her words where the server counts it (S38)", async () => {
    const { onPassed, onContinue } = mount();
    fill();
    await check();

    expect(onPassed).toHaveBeenCalledTimes(1);
    expect(screen.getByRole("status")).toHaveTextContent(TYPED_COPY.matchHeading);
    expect(screen.getByText("Your working is all there. Let's carry on.")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Keep going" }));
    expect(onContinue).toHaveBeenCalledTimes(1);
  });

  it("passes nothing and says nothing where the server does not count it", async () => {
    const { onPassed, onBackToOptions } = mount(
      vi.fn().mockResolvedValue(reply({ countsAsCheckPass: false })),
    );
    fill();
    await check();

    expect(onPassed).not.toHaveBeenCalled();
    expect(screen.queryByText(TYPED_COPY.matchHeading)).toBeNull();
    // "Let's carry on" would be untrue: back to the check's options.
    expect(onBackToOptions).toHaveBeenCalledTimes(1);
  });
});

describe("needs work", () => {
  const needsWork = () =>
    mount(vi.fn().mockResolvedValue(reply({ status: "needs_work", countsAsCheckPass: false })));

  it("says her words, and Add the rest goes back to the boxes with what was typed", async () => {
    const { submit, onPassed } = needsWork();
    fill();
    await check();

    expect(screen.getByRole("status")).toHaveTextContent("There's more to do on this one");
    expect(
      screen.getByText("Part of the working is still missing. Add the rest, or keep going."),
    ).toBeInTheDocument();
    expect(onPassed).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole("button", { name: "Add the rest" }));
    expect(box(STEPS[0].prompt)).toHaveValue(" 4 ");
    expect(box(STEPS[1].prompt)).toHaveValue("3/4");

    // What is added is a new submission, not the last one again.
    await check();
    expect(submit.mock.calls[1][1]).not.toBe(submit.mock.calls[0][1]);
  });

  it("Keep going goes back to the check's options", async () => {
    const { onBackToOptions } = needsWork();
    fill();
    await check();

    fireEvent.click(screen.getByRole("button", { name: "Keep going" }));

    expect(onBackToOptions).toHaveBeenCalledTimes(1);
  });
});

describe("the wait (SCRUM-315)", () => {
  it("says its one line past two seconds", async () => {
    vi.useFakeTimers();
    mount(vi.fn().mockReturnValue(new Promise(() => {})));
    fill();
    fireEvent.click(screen.getByRole("button", { name: "Check" }));

    expect(screen.queryByText(MARK_WAIT_LINE)).toBeNull();
    act(() => void vi.advanceTimersByTime(SLOW_MARK_MS + 10));
    expect(screen.getByText(MARK_WAIT_LINE)).toBeInTheDocument();
  });

  it("offers Send again only on a real failure, as the same submission", async () => {
    const submit = vi
      .fn()
      .mockRejectedValueOnce(new Error("offline"))
      .mockResolvedValueOnce(reply({ countsAsCheckPass: true }));
    const { onPassed } = mount(submit);
    fill();
    await check();

    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: SEND_AGAIN }));
    });

    expect(submit.mock.calls[1][1]).toBe(submit.mock.calls[0][1]);
    expect(onPassed).toHaveBeenCalledTimes(1);
  });
});
