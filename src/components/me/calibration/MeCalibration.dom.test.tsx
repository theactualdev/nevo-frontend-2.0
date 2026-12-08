import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import { clearSession, setSession } from "@/lib/auth/session";
import { fixturesFor, meFetch, type Fixtures } from "@/lib/mocks/me";
import { MeCalibration } from "./MeCalibration";

/**
 * 58 CALIBRATION (Nevo Calibration Frame, approved): what the learner
 * expected to reach in a lesson's check, against what they reached, in plain
 * language. Two named levels and one sentence. No score, no percentage, no
 * bar and no gap figure, and none of the three outcomes louder than the
 * others: going further than expected is not celebrated, because that would
 * make falling short a mark.
 *
 * Only what the frame draws is shown. Nothing of it is shown when there is no
 * prediction, when no check question has been answered since it, or when one
 * was answered and no level was reached: that heading is not written yet
 * (ME-C8). The server says so with `reached` null, and a gap counted from
 * below Knowing, so it can be any of over by one, two or three.
 *
 * Its one control is Back to Home (M33, Lydia, 8 Dec, §19): under the card
 * when there is one, and alone once the read has settled with nothing to
 * draw. 58 has no bottom nav on a phone, so without it the page would be a
 * dead end there.
 */
const PREDICTION = "GET /api/v1/me/checks/lesson-1/prediction";

const judged = (over: Record<string, unknown> = {}) => ({
  lessonId: "lesson-1",
  predicted: "application",
  predictedAt: "2027-02-01T09:00:00Z",
  reached: "application",
  answered: true,
  gap: "matched",
  ...over,
});

function serve(fixtures: Fixtures) {
  const stub = meFetch(fixtures);
  vi.stubGlobal("fetch", vi.fn(stub.fetch));
  return stub;
}

/** M33: Back to Home, to Home, and nothing else on the page. */
function onlyTheWayOn() {
  expect(screen.getByRole("link", { name: "Back to Home" })).toHaveAttribute("href", "/me/home");
  expect(document.body.textContent).toBe("Back to Home");
}

/** The screen once its read has settled into `marker`. */
async function settled(marker: string) {
  render(<MeCalibration lessonId="lesson-1" />);
  await waitFor(() =>
    expect(document.querySelector(`[data-me-calibration="${marker}"]`)).not.toBeNull(),
  );
}

beforeEach(() => {
  setSession({
    token: "tok",
    expiresAt: new Date(Date.now() + 60 * 60 * 1000).toISOString(),
    userId: "learner-1",
    role: "student",
  });
});
afterEach(() => {
  cleanup();
  clearSession();
  vi.unstubAllGlobals();
});

describe("58, what the learner expected against what they reached", () => {
  it("expected more than they reached: the seeded scenario, in the frame's words", async () => {
    const stub = serve(fixturesFor("calibration-after-lesson"));
    render(<MeCalibration lessonId="lesson-1" />);

    expect(
      await screen.findByRole("heading", {
        level: 1,
        name: "You expected Analysis. You reached Application.",
      }),
    ).toBeInTheDocument();
    expect(screen.getByText("You expected to go further on this one.")).toBeInTheDocument();
    expect(stub.misses).toEqual([]);
  });

  it("expected and reached the same level: the level named twice, and no praise", async () => {
    serve({ [PREDICTION]: judged() });
    render(<MeCalibration lessonId="lesson-1" />);

    expect(
      await screen.findByRole("heading", {
        level: 1,
        name: "You expected Application. You reached Application.",
      }),
    ).toBeInTheDocument();
    expect(screen.getByText("That is where you expected to land.")).toBeInTheDocument();
  });

  it("reached more than they expected: the same shape in the other direction", async () => {
    serve({
      [PREDICTION]: judged({ predicted: "knowing_and_understanding", gap: "under_by_one" }),
    });
    render(<MeCalibration lessonId="lesson-1" />);

    expect(
      await screen.findByRole("heading", {
        level: 1,
        name: "You expected Knowing. You reached Application.",
      }),
    ).toBeInTheDocument();
    expect(screen.getByText("You went further than you expected.")).toBeInTheDocument();
  });

  it.each([
    ["over_by_two", "analysis_and_evaluation", "knowing_and_understanding", "You expected to go further on this one."],
    ["under_by_two", "knowing_and_understanding", "analysis_and_evaluation", "You went further than you expected."],
  ])("says the same of a gap of two (%s) as of one", async (gap, predicted, reached, line) => {
    serve({ [PREDICTION]: judged({ predicted, reached, gap }) });
    render(<MeCalibration lessonId="lesson-1" />);

    expect(await screen.findByText(line)).toBeInTheDocument();
  });

  it("draws the expected level as an outline chip and the reached one filled", async () => {
    serve({
      [PREDICTION]: judged({ predicted: "knowing_and_understanding", gap: "under_by_one" }),
    });
    render(<MeCalibration lessonId="lesson-1" />);

    await screen.findByRole("heading", { level: 1 });
    expect(screen.getByText("You expected", { selector: "span" })).toBeInTheDocument();
    expect(screen.getByText("You reached", { selector: "span" })).toBeInTheDocument();
    const expected = screen.getByText("Knowing", { selector: "span" });
    const reached = screen.getByText("Application", { selector: "span" });
    expect(expected.className).toMatch(/(^|\s)border-nevo-violet(\s|$)/);
    expect(expected.className).not.toMatch(/bg-nevo-navy/);
    expect(reached.className).toMatch(/(^|\s)bg-nevo-navy(\s|$)/);
    // The frame's chips are content-box: the outline's border sits outside
    // its 34, so it stands 37 to the filled chip's 34, bottoms aligned.
    // jsdom lays nothing out, so this is asserted where it lives.
    expect(expected.className).toMatch(/(^|\s)box-content(\s|$)/);
  });

  it("shows no score, percentage or figure of any kind", async () => {
    serve(fixturesFor("calibration-after-lesson"));
    render(<MeCalibration lessonId="lesson-1" />);

    await screen.findByRole("heading", { level: 1 });
    expect(document.body.textContent).not.toMatch(/\d|%/);
    expect(screen.queryByRole("progressbar")).toBeNull();
    expect(screen.queryByRole("meter")).toBeNull();
  });

  it("makes none of the three outcomes louder than the others", async () => {
    const drawn: string[] = [];
    for (const over of [
      {},
      { predicted: "analysis_and_evaluation", gap: "over_by_one" },
      { predicted: "knowing_and_understanding", gap: "under_by_one" },
    ]) {
      serve({ [PREDICTION]: judged(over) });
      const view = render(<MeCalibration lessonId="lesson-1" />);
      const heading = await screen.findByRole("heading", { level: 1 });
      const card = heading.parentElement!;
      drawn.push(
        [card, heading, ...Array.from(card.children)].map((node) => node.className).join("|"),
      );
      view.unmount();
      vi.unstubAllGlobals();
    }

    expect(new Set(drawn).size).toBe(1);
  });
});

describe("58 shows nothing but its way on when there is nothing it draws", () => {
  it("while the read is under way, not even the way on", () => {
    serve({});
    render(<MeCalibration lessonId="lesson-1" />);

    expect(document.querySelector('[data-me-calibration="reading"]')).not.toBeNull();
    expect(screen.queryByRole("heading")).toBeNull();
    expect(screen.queryByRole("link")).toBeNull();
  });

  it("when there is no prediction for the lesson", async () => {
    serve({ [PREDICTION]: { __status: 404, body: { detail: { code: "no_prediction" } } } });
    await settled("unshown:none");

    expect(screen.queryByRole("heading")).toBeNull();
    onlyTheWayOn();
  });

  it("when no check question has been answered since the prediction", async () => {
    serve({ [PREDICTION]: judged({ reached: null, answered: false, gap: null }) });
    await settled("unshown:unanswered");

    expect(screen.queryByRole("heading")).toBeNull();
    onlyTheWayOn();
  });

  it.each([
    ["knowing_and_understanding", "over_by_one"],
    ["application", "over_by_two"],
    ["analysis_and_evaluation", "over_by_three"],
  ])(
    "when a question was answered and no level reached (predicted %s, %s): ME-C8 is unwritten",
    async (predicted, gap) => {
      serve({ [PREDICTION]: judged({ predicted, reached: null, answered: true, gap }) });
      await settled("unshown:held");

      expect(screen.queryByRole("heading")).toBeNull();
      onlyTheWayOn();
    },
  );

  it("when the read fails", async () => {
    serve({ [PREDICTION]: { __status: 500, body: { detail: "boom" } } });
    await settled("unshown:unread");

    expect(screen.queryByRole("heading")).toBeNull();
    onlyTheWayOn();
  });
});

describe("58's one control, Back to Home (M33, Lydia, 8 Dec, §19)", () => {
  it("stands under the card, outside it, and goes Home", async () => {
    serve(fixturesFor("calibration-after-lesson"));
    render(<MeCalibration lessonId="lesson-1" />);

    const card = (await screen.findByRole("heading", { level: 1 })).parentElement!;
    const home = screen.getByRole("link", { name: "Back to Home" });
    expect(home).toHaveAttribute("href", "/me/home");
    expect(card.contains(home)).toBe(false);
    expect(card.compareDocumentPosition(home) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it("is the page's one control, drawn as the navy primary", async () => {
    serve(fixturesFor("calibration-after-lesson"));
    render(<MeCalibration lessonId="lesson-1" />);

    await screen.findByRole("heading", { level: 1 });
    const home = screen.getByRole("link", { name: "Back to Home" });
    expect(screen.getAllByRole("link")).toEqual([home]);
    expect(screen.queryAllByRole("button")).toEqual([]);
    expect(home.className).toMatch(/(^|\s)bg-nevo-navy(\s|$)/);
  });
});
