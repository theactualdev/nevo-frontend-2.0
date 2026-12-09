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
 * prediction, or when no check question has been answered since it.
 *
 * When one was answered and no level was reached, the heading is Lydia's "Not
 * this time." over the comparison as drawn (M25, 8 Dec, §19): the expected
 * chip alone, with no arrow and no empty second chip, then the frame's line
 * for expecting more. The server says so with `reached` null, and a gap
 * counted from below Knowing, so it can be any of over by one, two or three.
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

  it("draws its card with the frame's corner, 12", async () => {
    serve({ [PREDICTION]: judged() });
    render(<MeCalibration lessonId="lesson-1" />);

    const heading = await screen.findByRole("heading", { level: 1 });
    // jsdom lays nothing out, so the corner is asserted where it lives:
    // Nevo Calibration Frame's card is `border-radius:12px`, and the theme's
    // `rounded-xl` is 14.
    const card = heading.closest(".bg-nevo-cream-elevated");
    expect(card?.className.split(/\s+/)).toContain("rounded-[12px]");
    expect(card?.className.split(/\s+/)).not.toContain("rounded-xl");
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

describe("58 when a question was answered and no level reached (M25, Lydia, 8 Dec, §19)", () => {
  const unreached = (predicted: string, gap: string) =>
    judged({ predicted, reached: null, answered: true, gap });

  it.each([
    ["knowing_and_understanding", "over_by_one", "Knowing"],
    ["application", "over_by_two", "Application"],
    ["analysis_and_evaluation", "over_by_three", "Analysis"],
  ])(
    "predicted %s, %s: Not this time., the expected chip, then the frame's line",
    async (predicted, gap, word) => {
      serve({ [PREDICTION]: unreached(predicted, gap) });
      await settled("unreached");

      expect(
        screen.getByRole("heading", { level: 1, name: "Not this time." }),
      ).toBeInTheDocument();
      expect(screen.getByText("You expected", { selector: "span" })).toBeInTheDocument();
      expect(screen.getByText(word, { selector: "span" }).className).toMatch(
        /(^|\s)border-nevo-violet(\s|$)/,
      );
      expect(screen.getByText("You expected to go further on this one.")).toBeInTheDocument();
    },
  );

  it("draws the expected chip alone: no arrow, and no empty second chip", async () => {
    serve({ [PREDICTION]: unreached("application", "over_by_two") });
    await settled("unreached");

    const card = screen.getByRole("heading", { level: 1 }).parentElement!;
    expect(screen.getAllByText(/^You (expected|reached)$/)).toHaveLength(1);
    expect(screen.queryByText("You reached")).toBeNull();
    expect(card.querySelector("svg")).toBeNull();
  });

  it("shows no score, percentage or figure of any kind", async () => {
    serve({ [PREDICTION]: unreached("analysis_and_evaluation", "over_by_three") });
    await settled("unreached");

    expect(document.body.textContent).not.toMatch(/\d|%/);
  });

  it("is no louder and no quieter than the outcomes the frame draws", async () => {
    const drawn: string[] = [];
    for (const read of [judged(), unreached("application", "over_by_two")]) {
      serve({ [PREDICTION]: read });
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

  it("has Back to Home under it, as the others do (M33)", async () => {
    serve({ [PREDICTION]: unreached("knowing_and_understanding", "over_by_one") });
    await settled("unreached");

    const card = screen.getByRole("heading", { level: 1 }).parentElement!;
    const home = screen.getByRole("link", { name: "Back to Home" });
    expect(screen.getAllByRole("link")).toEqual([home]);
    expect(card.compareDocumentPosition(home) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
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
    ["no level reached, and a gap that is not over", { reached: null, gap: "matched" }],
    ["a question answered, and no gap", { gap: null }],
  ])("when the server sends what no frame draws: %s", async (_, over) => {
    serve({ [PREDICTION]: judged(over) });
    await settled("unshown:undrawn");

    expect(screen.queryByRole("heading")).toBeNull();
    onlyTheWayOn();
  });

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
