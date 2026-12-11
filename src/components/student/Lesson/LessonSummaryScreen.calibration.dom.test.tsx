import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import type { MeHeldWords } from "@/components/me/app/heldWords";
import { learnerHrefs } from "@/lib/lessons/learnerHrefs";
import type { Lesson } from "@/lib/types";
import { LearnerRouteProvider } from "../learnerRoute";

/**
 * THE WAY INTO 58 FROM THE LESSON SUMMARY (Lydia's M32, and her M42 open).
 * 58 follows the summary only when the server says a prediction was made and
 * compared (`meCalibrationNext`). The summary's one way on says "Back to
 * lessons", which would be untrue if it led to 58, so it leads there only
 * once she has worded the button, and only on /me.
 */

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

const { push, calibrationNext } = vi.hoisted(() => ({
  push: vi.fn(),
  calibrationNext: vi.fn(),
}));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push, replace: vi.fn(), back: vi.fn() }),
}));
vi.mock("@/components/me/calibration/meCalibrationNext", () => ({
  meCalibrationNext: calibrationNext,
}));

import { LessonSummaryScreen } from "./LessonSummaryScreen";

const lesson = {
  id: "osmosis-1",
  title: "Osmosis",
  segments: [],
  summary: { recap: "You explored osmosis.", covered: "What osmosis is" },
} as unknown as Lesson;

const CALIBRATION = "/me/lessons/osmosis-1/calibration";

const onMe = (ui: ReactNode) => render(<LearnerRouteProvider route="me">{ui}</LearnerRouteProvider>);

beforeEach(() => {
  push.mockReset();
  calibrationNext.mockReset();
});

afterEach(() => {
  cleanup();
  held.words = {};
});

describe("the summary's way on, on /me", () => {
  it("is Back to lessons until Lydia words the button, and 58 is not asked after", async () => {
    calibrationNext.mockResolvedValue(CALIBRATION);
    onMe(<LessonSummaryScreen lesson={lesson} />);

    fireEvent.click(screen.getByRole("button", { name: "Back to lessons" }));
    expect(push).toHaveBeenCalledWith(learnerHrefs("me").lessons);
    expect(calibrationNext).not.toHaveBeenCalled();
  });

  it("reads her word and leads to 58 when 58 follows this lesson", async () => {
    held.words = { toCalibration: "NEXT" };
    calibrationNext.mockResolvedValue(CALIBRATION);
    onMe(<LessonSummaryScreen lesson={lesson} />);

    fireEvent.click(await screen.findByRole("button", { name: "NEXT" }));
    expect(calibrationNext).toHaveBeenCalledWith("osmosis-1");
    expect(push).toHaveBeenCalledWith(CALIBRATION);
    expect(screen.queryByRole("button", { name: "Back to lessons" })).toBeNull();
  });

  it("stays Back to lessons on a lesson 58 does not follow", async () => {
    held.words = { toCalibration: "NEXT" };
    calibrationNext.mockResolvedValue(null);
    onMe(<LessonSummaryScreen lesson={lesson} />);

    await waitFor(() => expect(calibrationNext).toHaveBeenCalledWith("osmosis-1"));
    fireEvent.click(screen.getByRole("button", { name: "Back to lessons" }));
    expect(push).toHaveBeenCalledWith(learnerHrefs("me").lessons);
    expect(screen.queryByRole("button", { name: "NEXT" })).toBeNull();
  });
});

describe("the summary's way on, at school", () => {
  it("never asks after 58, worded or not", async () => {
    held.words = { toCalibration: "NEXT" };
    calibrationNext.mockResolvedValue(CALIBRATION);
    render(<LessonSummaryScreen lesson={lesson} />);

    fireEvent.click(screen.getByRole("button", { name: "Back to lessons" }));
    expect(push).toHaveBeenCalledWith(learnerHrefs("school").lessons);
    expect(calibrationNext).not.toHaveBeenCalled();
  });
});
