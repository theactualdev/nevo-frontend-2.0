import { beforeEach, describe, expect, it, vi } from "vitest";
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { ApiError } from "@/lib/api/client";

const { lessons } = vi.hoisted(() => ({ lessons: vi.fn() }));
vi.mock("@/lib/api/me/library", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/api/me/library")>();
  return { ...actual, meLibraryApi: { ...actual.meLibraryApi, lessons } };
});
const router = vi.hoisted(() => ({ push: vi.fn() }));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: router.push, replace: vi.fn(), back: vi.fn() }),
}));
/** The upload's real words by default; test words only where a test sets them. */
const words = vi.hoisted(() => ({ ruled: null as MeUploadWords | null }));
vi.mock("./uploadWords", async (importOriginal) => {
  const real = await importOriginal<typeof import("./uploadWords")>();
  return {
    ...real,
    get ME_UPLOAD_WORDS() {
      return words.ruled ?? real.ME_UPLOAD_WORDS;
    },
  };
});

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

import type { MeHeldWords } from "@/components/me/app/heldWords";
import { isOpenableLesson, isPreparingLesson } from "@/lib/api/me/library";
import { POLL_MS } from "@/hooks/useStagedUpload";
import type { MeUploadWords } from "./uploadWords";
import { MeLessons } from "./MeLessons";
import { timeLine } from "./MeLessonPreview";

/**
 * /me's Lessons tab: the learner's own lessons from `GET /lessons`
 * (`_individual_lessons`). Since 0cc6e3a each carries the learner's own
 * `progress` (ME-K18), so frame 20's marks and chips and 21's partway and
 * finished rows are drawn from it. A lesson with no progress says nothing
 * about it.
 */

const lesson = (over: Record<string, unknown> = {}) => ({
  id: "l-1",
  title: "Osmosis",
  description: null,
  status: "completed",
  sourceType: "pdf",
  segmentCount: 9,
  subject: "Biology",
  estimatedMinutes: 24,
  failureReason: null,
  incidentId: null,
  createdAt: "2026-11-24T09:00:00Z",
  ...over,
});

const tab = () => document.querySelector("[data-me-lessons]") as HTMLElement;

const open = async (rows: unknown = [lesson()]) => {
  if (rows instanceof Error) lessons.mockRejectedValue(rows);
  else lessons.mockResolvedValue(rows);
  render(<MeLessons />);
  await waitFor(() => expect(tab().dataset.meLessons).not.toBe("reading"));
};

const card = (title: string) => screen.getByRole("button", { name: new RegExp(title) });

/** The hold: every one of the upload's slots null. */
const HELD: MeUploadWords = {
  entry: null,
  heading: null,
  choose: null,
  types: null,
  subject: null,
  send: null,
  preparing: null,
  stages: {},
  ready: null,
  resumed: null,
  card: null,
  couldNotPrepare: null,
  unreachable: null,
  askAgain: null,
  again: null,
};

beforeEach(() => {
  lessons.mockReset();
  router.push.mockReset();
  words.ruled = null;
  held.words = {};
});

/**
 * THE UPLOAD ENTRY: nothing on the tab while the upload's words are held, in
 * any state - and the way in, under the heading, in Lydia's words (M10, 8
 * Dec). "Nothing to show" below pins the empty states to the heading and the
 * way in, and nothing else.
 */
describe("the upload entry", () => {
  const entry = () => document.querySelector('a[href="/me/upload"]');

  it.each([
    ["a list", [lesson()]],
    ["no lessons", []],
    ["a list that cannot be read", new ApiError(503, "HTTP 503")],
  ])("is not drawn on %s while the words are held", async (_, rows) => {
    words.ruled = HELD;
    await open(rows);

    expect(entry()).toBeNull();
  });

  it("is not drawn while the list is still being read and the words are held", () => {
    words.ruled = HELD;
    lessons.mockReturnValue(new Promise(() => {}));
    render(<MeLessons />);

    expect(tab().dataset.meLessons).toBe("reading");
    expect(tab().textContent).toBe("Lessons");
  });

  it.each([
    ["a list", [lesson()]],
    ["no lessons", []],
    ["a list that cannot be read", new ApiError(503, "HTTP 503")],
  ])("is the way in on %s, in Lydia's words", async (_, rows) => {
    await open(rows);

    expect(screen.getByRole("link", { name: "Add a lesson" })).toBe(entry());
  });
});

describe("the list", () => {
  it("draws each lesson the learner uploaded, under its subject, with its time", async () => {
    await open([
      lesson(),
      lesson({ id: "l-2", title: "Cell division", estimatedMinutes: 18 }),
      lesson({ id: "l-3", title: "Supply and demand", subject: "Economics" }),
    ]);

    expect(tab().dataset.meLessons).toBe("list");
    expect(screen.getByRole("heading", { level: 2, name: "Biology" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { level: 2, name: "Economics" })).toBeInTheDocument();
    expect(card("Osmosis")).toHaveTextContent("About 24 min");
    expect(card("Cell division")).toHaveTextContent("About 18 min");
  });

  it("opens a lesson prepared with review notes the same way as any other", async () => {
    await open([lesson({ status: "completed_with_review" })]);

    expect(card("Osmosis")).toBeInTheDocument();
  });

  it("puts a lesson with no subject under no heading, never an invented one", async () => {
    await open([lesson({ subject: null }), lesson({ id: "l-2", title: "Essay notes", subject: "  " })]);

    expect(screen.queryByRole("heading", { level: 2 })).not.toBeInTheDocument();
    expect(card("Osmosis")).toBeInTheDocument();
    expect(card("Essay notes")).toBeInTheDocument();
  });

  it("draws no mark on a lesson the server sends no progress for", async () => {
    await open([lesson(), lesson({ id: "l-2", title: "Cell division", progress: null })]);

    expect(screen.queryByRole("img", { name: /^(Completed|In progress|Not started)$/ })).not.toBeInTheDocument();
  });

  it("leaves out a lesson that could not be prepared until ME-D11 draws it", async () => {
    await open([
      lesson(),
      lesson({
        id: "l-2",
        title: "Photosynthesis",
        status: "failed",
        failureReason: "Nevo could not prepare this one.",
      }),
    ]);

    expect(screen.queryByText("Photosynthesis")).not.toBeInTheDocument();
    expect(tab()).not.toHaveTextContent("could not prepare");
    expect(card("Osmosis")).toBeInTheDocument();
  });
});

describe("a lesson still being prepared (M10)", () => {
  const preparing = () => document.querySelector("[data-lesson-preparing]") as HTMLElement;

  it.each(["pending", "processing"])(
    "is its card, saying Lydia's 'Being prepared' in place of its time: %s",
    async (status) => {
      await open([lesson(), lesson({ id: "l-2", title: "Photosynthesis", status })]);

      expect(preparing()).toHaveTextContent("Photosynthesis");
      expect(preparing()).toHaveTextContent("Being prepared");
      expect(preparing()).not.toHaveTextContent(/min|part/);
      expect(card("Osmosis")).toBeInTheDocument();
    },
  );

  it("does not open: there is nothing to open yet", async () => {
    await open([lesson({ id: "l-2", title: "Photosynthesis", status: "processing" })]);

    expect(preparing().tagName).not.toBe("BUTTON");
    expect(preparing().closest("button, a")).toBeNull();
    expect(screen.queryByRole("button", { name: /Photosynthesis/ })).not.toBeInTheDocument();
    fireEvent.click(preparing());
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(router.push).not.toHaveBeenCalled();
  });

  it("becomes the lesson once it is prepared, without the page reopening", async () => {
    // The tab reads the list again on the upload's interval while anything is
    // being prepared (`useMeLibraryLessons`), so the card never says "Being
    // prepared" of a lesson that is ready (an untrue state, Lydia, 4 Nov).
    vi.useFakeTimers({ shouldAdvanceTime: true });
    try {
      lessons
        .mockResolvedValueOnce([lesson({ id: "l-2", title: "Photosynthesis", status: "processing" })])
        .mockResolvedValue([lesson({ id: "l-2", title: "Photosynthesis" })]);
      render(<MeLessons />);
      await waitFor(() => expect(preparing()).not.toBeNull());

      await act(async () => {
        await vi.advanceTimersByTimeAsync(POLL_MS);
      });

      expect(preparing()).toBeNull();
      expect(card("Photosynthesis")).toBeInTheDocument();
    } finally {
      vi.useRealTimers();
    }
  });

  it("is a list on its own, searchable like any other", async () => {
    await open([lesson({ id: "l-2", title: "Photosynthesis", status: "pending" })]);

    expect(tab().dataset.meLessons).toBe("list");
    fireEvent.change(screen.getByLabelText("Search lessons"), { target: { value: "osm" } });
    expect(preparing()).toBeNull();
  });

  it("is left out while its word is held", async () => {
    words.ruled = HELD;
    await open([lesson(), lesson({ id: "l-2", title: "Photosynthesis", status: "pending" })]);

    expect(screen.queryByText("Photosynthesis")).not.toBeInTheDocument();
    expect(card("Osmosis")).toBeInTheDocument();
  });
});

/** ME-K18 (0cc6e3a): each lesson's `progress` is the learner's own, so 20 marks it and 20's chips sort by it. */
describe("the learner's progress on each lesson", () => {
  const MIXED = [
    lesson({ id: "l-1", title: "Osmosis", progress: { status: "completed", completedAt: "2026-12-01T10:00:00Z" } }),
    lesson({ id: "l-2", title: "Cell division", progress: { status: "in_progress" } }),
    lesson({ id: "l-3", title: "Enzymes", progress: { status: "not_started" } }),
    lesson({ id: "l-4", title: "Respiration" }),
  ];
  const chip = (name: string) => screen.getByRole("button", { name });
  const empty = (line: string) => screen.getByRole("heading", { name: line });

  it("marks each card as the server says, as 20 draws them", async () => {
    await open(MIXED);

    expect(within(card("Osmosis")).getByRole("img", { name: "Completed" })).toBeInTheDocument();
    expect(within(card("Cell division")).getByRole("img", { name: "In progress" })).toBeInTheDocument();
    expect(within(card("Enzymes")).getByRole("img", { name: "Not started" })).toBeInTheDocument();
    expect(within(card("Respiration")).queryByRole("img")).not.toBeInTheDocument();
    // 20's rings, as the school's tab draws them: violet in progress, faint not started.
    expect(within(card("Cell division")).getByRole("img")).toHaveClass("border-2", "border-nevo-violet");
    expect(within(card("Enzymes")).getByRole("img")).toHaveClass("border-2", "border-nevo-near-black/28");
    expect(within(card("Enzymes")).getByRole("img")).not.toHaveClass("border-nevo-violet");
  });

  it("draws no mark for a status it does not know", async () => {
    await open([lesson({ progress: { status: "paused" } })]);

    expect(within(card("Osmosis")).queryByRole("img")).not.toBeInTheDocument();
  });

  it("draws no mark on a lesson still being prepared", async () => {
    words.ruled = null;
    await open([lesson({ status: "processing", progress: { status: "not_started" } })]);

    const preparing = tab().querySelector("[data-lesson-preparing]") as HTMLElement;
    expect(preparing).toBeInTheDocument();
    expect(within(preparing).queryByRole("img")).not.toBeInTheDocument();
  });

  it("offers 20's four chips, everything first", async () => {
    await open(MIXED);

    expect(chip("All")).toHaveAttribute("aria-pressed", "true");
    for (const name of ["In progress", "Not started", "Completed"]) {
      expect(chip(name)).toHaveAttribute("aria-pressed", "false");
    }
  });

  it.each([
    ["In progress", "Cell division"],
    ["Not started", "Enzymes"],
    ["Completed", "Osmosis"],
  ])("narrows to %s, and leaves out a lesson with no progress", async (name, kept) => {
    await open(MIXED);

    fireEvent.click(chip(name));

    expect(chip(name)).toHaveAttribute("aria-pressed", "true");
    expect(card(kept)).toBeInTheDocument();
    for (const title of ["Osmosis", "Cell division", "Enzymes", "Respiration"].filter((t) => t !== kept)) {
      expect(screen.queryByRole("button", { name: new RegExp(title) })).not.toBeInTheDocument();
    }
  });

  it("puts a lesson with no progress under All only", async () => {
    await open(MIXED);

    fireEvent.click(chip("Completed"));
    fireEvent.click(chip("All"));

    expect(card("Respiration")).toBeInTheDocument();
  });

  it.each([
    ["In progress", "Nothing in progress right now."],
    ["Not started", "Nothing waiting."],
    ["Completed", "No completed lessons yet"],
  ])("with nothing under %s, says 29's words over its figure, and clears", async (name, line) => {
    await open([lesson({ id: "l-9", title: "Photosynthesis" })]);

    fireEvent.click(chip(name));

    expect(empty(line)).toBeInTheDocument();
    // The page fills the shell so 29's figure and words sit centred in it.
    expect(tab()).toHaveClass("flex-1", "basis-0");
    const art = tab().querySelector("[data-empty-art] img");
    expect(decodeURIComponent(art?.getAttribute("src") ?? "")).toContain("/illustrations/empty-search.png");
    expect(screen.queryByRole("heading", { name: "No lessons match your search" })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Clear filter" }));
    expect(chip("All")).toHaveAttribute("aria-pressed", "true");
    expect(card("Photosynthesis")).toBeInTheDocument();
    expect(tab()).not.toHaveClass("flex-1");
  });

  it("names the search when a search is what finds nothing, and Clear search keeps the chip on", async () => {
    await open(MIXED);

    fireEvent.click(chip("Completed"));
    fireEvent.change(screen.getByLabelText("Search lessons"), { target: { value: "enzy" } });

    expect(screen.getByRole("heading", { name: "No lessons match your search" })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Clear search" }));
    expect(card("Osmosis")).toBeInTheDocument();
  });
});

describe("search", () => {
  it("narrows by title", async () => {
    await open([lesson(), lesson({ id: "l-2", title: "Cell division" })]);

    fireEvent.change(screen.getByLabelText("Search lessons"), { target: { value: "cell" } });

    expect(screen.queryByText("Osmosis")).not.toBeInTheDocument();
    expect(card("Cell division")).toBeInTheDocument();
  });

  it("finding nothing, says so in the frame's words and clears", async () => {
    await open();

    fireEvent.change(screen.getByLabelText("Search lessons"), { target: { value: "zzz" } });

    expect(screen.getByRole("heading", { name: "No lessons match your search" })).toBeInTheDocument();
    expect(tab()).toHaveTextContent("Try a different word, or clear the search to see everything.");
    fireEvent.click(screen.getByRole("button", { name: "Clear search" }));
    expect(card("Osmosis")).toBeInTheDocument();
  });

  it("finding nothing, draws the frame's own figure: the one thinking, hand to chin", async () => {
    await open();

    fireEvent.change(screen.getByLabelText("Search lessons"), { target: { value: "zzz" } });

    const art = tab().querySelector("[data-empty-art] img");
    // next/image asks for it through its optimiser, by its own address.
    expect(decodeURIComponent(art?.getAttribute("src") ?? "")).toContain("/illustrations/empty-search.png");
  });
});

describe("the preview", () => {
  it("shows the lesson's title, subject, time and own description, and starts it on /me", async () => {
    await open([lesson({ description: "How water crosses a membrane." })]);

    fireEvent.click(card("Osmosis"));
    const sheet = await screen.findByRole("dialog");

    expect(within(sheet).getByRole("heading", { name: "Osmosis" })).toBeInTheDocument();
    expect(sheet).toHaveTextContent("Biology");
    expect(sheet).toHaveTextContent("About 24 minutes");
    expect(sheet).toHaveTextContent("How water crosses a membrane.");
    expect(sheet).not.toHaveTextContent(/partway|finished/);

    fireEvent.click(within(sheet).getByRole("button", { name: "Start" }));
    expect(router.push).toHaveBeenCalledWith("/me/lessons/l-1");
  });

  it("partway through, says so with 21's line and no bar - the list carries no fraction - and continues", async () => {
    await open([lesson({ progress: { status: "in_progress" } })]);

    fireEvent.click(card("Osmosis"));
    const sheet = await screen.findByRole("dialog");

    expect(sheet).toHaveTextContent("You're partway through this one");
    expect(within(sheet).queryByRole("progressbar")).not.toBeInTheDocument();
    expect(sheet).not.toHaveTextContent("You finished this one.");
    fireEvent.click(within(sheet).getByRole("button", { name: "Continue" }));
    expect(router.push).toHaveBeenCalledWith("/me/lessons/l-1");
  });

  it("finished, draws 21's finished row and looks again", async () => {
    await open([lesson({ progress: { status: "completed", completedAt: "2026-12-01T10:00:00Z" } })]);

    fireEvent.click(card("Osmosis"));
    const sheet = await screen.findByRole("dialog");

    expect(sheet).toHaveTextContent("You finished this one.");
    expect(sheet.querySelector("[data-finished-disc]")).toBeInTheDocument();
    expect(sheet).not.toHaveTextContent("partway");
    fireEvent.click(within(sheet).getByRole("button", { name: "Look again" }));
    expect(router.push).toHaveBeenCalledWith("/me/lessons/l-1");
  });

  it.each([
    ["not started", { status: "not_started" }],
    ["sent no progress", null],
    ["sent a status it does not know", { status: "paused" }],
  ])("%s, says nothing of progress and starts", async (_, progress) => {
    await open([lesson({ progress })]);

    fireEvent.click(card("Osmosis"));
    const sheet = await screen.findByRole("dialog");

    expect(sheet).not.toHaveTextContent(/partway|finished/);
    expect(within(sheet).getByRole("button", { name: "Start" })).toBeInTheDocument();
  });

  it("starts on /me's own player, never the school's, with the id as one path segment", async () => {
    await open([lesson({ id: "a/b?c" })]);

    fireEvent.click(card("Osmosis"));
    const sheet = await screen.findByRole("dialog");
    fireEvent.click(within(sheet).getByRole("button", { name: "Start" }));

    expect(router.push).toHaveBeenCalledWith("/me/lessons/a%2Fb%3Fc");
  });

  it("draws no description line when the lesson has none", async () => {
    await open([lesson({ description: "   " })]);

    fireEvent.click(card("Osmosis"));
    const sheet = await screen.findByRole("dialog");

    expect(sheet.querySelectorAll("p")).toHaveLength(0);
  });

  it("draws no subject chip, not an empty one, when the upload named no subject", async () => {
    await open([lesson({ subject: null })]);

    fireEvent.click(card("Osmosis"));
    const sheet = await screen.findByRole("dialog");

    // The time sits alone on its row.
    expect(within(sheet).getByText("About 24 minutes").parentElement?.children).toHaveLength(1);
  });
});

/** The heading and the way in, and nothing else: no line of ours, and not the school's. */
describe("nothing to show", () => {
  const onlyTheHeading = () => {
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("Lessons");
    expect(tab().textContent).toBe("LessonsAdd a lesson");
    expect(screen.queryByLabelText("Search lessons")).not.toBeInTheDocument();
  };

  it("no lessons yet - and never 'Your lessons will show up here soon'", async () => {
    await open([]);

    expect(tab().dataset.meLessons).toBe("none");
    onlyTheHeading();
  });

  it("only lessons that could not be prepared", async () => {
    await open([lesson({ status: "failed" })]);

    expect(tab().dataset.meLessons).toBe("none");
    onlyTheHeading();
  });

  it("no lessons yet, once Lydia words it (M49): her line under 29's figure, and nothing else", async () => {
    held.words = { lessonsNone: "NONE LINE" };
    await open([]);

    expect(tab().dataset.meLessons).toBe("none");
    expect(screen.getByRole("heading", { level: 2, name: "NONE LINE" })).toBeInTheDocument();
    const art = tab().querySelector("[data-empty-art] img") as HTMLImageElement;
    expect(art.getAttribute("src")).toMatch(/empty-lessons-cut/);
    expect(tab().textContent).toBe("LessonsAdd a lessonNONE LINE");
    expect(screen.queryByLabelText("Search lessons")).not.toBeInTheDocument();
  });

  it("her no-lessons line is never said over a list that cannot be read", async () => {
    held.words = { lessonsNone: "NONE LINE" };
    await open(new ApiError(503, "HTTP 503"));

    expect(tab().dataset.meLessons).toBe("unread");
    onlyTheHeading();
  });

  it("a list that cannot be read", async () => {
    await open(new ApiError(503, "HTTP 503"));

    expect(tab().dataset.meLessons).toBe("unread");
    onlyTheHeading();
  });
});

describe("isOpenableLesson", () => {
  it("is the two prepared states, and nothing still preparing or failed", () => {
    expect(isOpenableLesson({ status: "completed" })).toBe(true);
    expect(isOpenableLesson({ status: "completed_with_review" })).toBe(true);
    expect(isOpenableLesson({ status: "pending" })).toBe(false);
    expect(isOpenableLesson({ status: "processing" })).toBe(false);
    expect(isOpenableLesson({ status: "failed" })).toBe(false);
  });
});

describe("isPreparingLesson", () => {
  it("is the two states before a lesson is prepared, and nothing else", () => {
    expect(isPreparingLesson({ status: "pending" })).toBe(true);
    expect(isPreparingLesson({ status: "processing" })).toBe(true);
    expect(isPreparingLesson({ status: "completed" })).toBe(false);
    expect(isPreparingLesson({ status: "completed_with_review" })).toBe(false);
    expect(isPreparingLesson({ status: "failed" })).toBe(false);
  });
});

describe("timeLine", () => {
  it("is the estimate, or the parts when nothing was estimated - never '0 min'", () => {
    expect(timeLine({ estimatedMinutes: 12, segmentCount: 4 })).toBe("About 12 min");
    expect(timeLine({ estimatedMinutes: 0, segmentCount: 4 })).toBe("4 parts");
    expect(timeLine({ segmentCount: 1 })).toBe("1 part");
  });
});
