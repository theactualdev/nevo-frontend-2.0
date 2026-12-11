import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import type { ReactNode } from "react";
import { HomeDashboard } from "./HomeDashboard";
import { LearnerRouteProvider } from "@/components/student/learnerRoute";
import { MeAccountProvider } from "@/components/me/app/MeAccount";
import { uploadIsRuled, type MeUploadWords } from "@/components/me/library/uploadWords";
import { POLL_MS } from "@/hooks/useStagedUpload";
import type { MeWhoAmI } from "@/lib/api/me/account";
import type { MeLesson } from "@/lib/api/me/library";
import type { DashboardProgressRow, LearningWork } from "@/lib/api/students";
import { clearSession, setSession } from "@/lib/auth/session";

/**
 * HOME ON /ME (plan 2 Dec, student lane item 4).
 *
 * The /me frame is the school's Home but for one line, the never-state's
 * ("Upload something to study and your first lesson appears here."). What
 * fills it is /me's own:
 *
 *  - The dashboard (`GET /students/me/dashboard`) is open to a /me account,
 *    and leaves its `assignments` key out altogether: a /me learner is never
 *    assigned anything (e074d67).
 *  - The learner's own lessons come from `GET /lessons`, through the
 *    library's read (the teacher lane's `meLibraryApi.lessons`).
 *  - Assignments, the daily warm-up, the due-concepts review and `users/me`
 *    all answer a /me account 403 `school_account_required`, so none is asked.
 *
 * THE NEVER-STATE'S LINE WAITS FOR UPLOAD. It tells the learner to upload,
 * and while the upload's words are not ruled there is no upload to go to
 * (`uploadIsRuled`). Lydia worded the upload on 8 Dec (M10), so the real
 * words are ruled. The words here are fixtures, never the real ones, so each
 * block says which Home it means: the first renders upload with no words (the
 * hold, kept for a word ever withdrawn), and everything after it Home as the
 * frame draws it, with upload worded.
 */

const dashboard = vi.hoisted(() => ({ useStudentDashboard: vi.fn() }));
vi.mock("@/hooks/useStudentDashboard", () => dashboard);

const calls = vi.hoisted(() => ({
  lessons: vi.fn(),
  assignments: vi.fn(),
  warmUp: vi.fn(),
  dueConcepts: vi.fn(),
  usersMe: vi.fn(),
}));
vi.mock("@/lib/api/me/library", async (orig) => {
  const actual = await orig<typeof import("@/lib/api/me/library")>();
  return { ...actual, meLibraryApi: { ...actual.meLibraryApi, lessons: calls.lessons } };
});
vi.mock("@/lib/api/assignments", async (orig) => {
  const actual = await orig<typeof import("@/lib/api/assignments")>();
  return { ...actual, assignmentsApi: { ...actual.assignmentsApi, list: calls.assignments } };
});
vi.mock("@/lib/api/baseline", async (orig) => {
  const actual = await orig<typeof import("@/lib/api/baseline")>();
  return {
    ...actual,
    baselineApi: { ...actual.baselineApi, recalibratePrompt: calls.warmUp },
  };
});
vi.mock("@/lib/api/students", async (orig) => {
  const actual = await orig<typeof import("@/lib/api/students")>();
  return {
    ...actual,
    studentsApi: { ...actual.studentsApi, dueConcepts: calls.dueConcepts },
  };
});
vi.mock("@/lib/api/users", async (orig) => {
  const actual = await orig<typeof import("@/lib/api/users")>();
  return { ...actual, usersApi: { ...actual.usersApi, me: calls.usersMe } };
});
/**
 * Upload's words, as each block sets them: fixtures, never the real ones, so
 * no test's meaning moves when the real words change. Until a block sets
 * them, upload has none.
 */
const words = vi.hoisted(() => {
  /** Upload with no words at all: the hold. */
  const none: MeUploadWords = {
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
  return { none, current: none };
});
vi.mock("@/components/me/library/uploadWords", async (importOriginal) => {
  const real = await importOriginal<typeof import("@/components/me/library/uploadWords")>();
  return {
    ...real,
    get ME_UPLOAD_WORDS() {
      return words.current;
    },
  };
});

const UNRULED = words.none;

/** Upload worded: a stand-in in every slot, so it is ruled whatever the rule asks. */
const RULED: MeUploadWords = {
  entry: "ENTRY",
  heading: "HEADING",
  choose: "CHOOSE",
  types: "TYPES",
  subject: "SUBJECT",
  send: "SEND",
  preparing: "PREPARING",
  stages: {
    receiving_file: "RECEIVING",
    reading_document: "READING",
    finding_sections: "FINDING",
    preparing_adaptations: "ADAPTING",
    ready_to_assign: "PREPARED",
  },
  ready: "READY",
  resumed: "RESUMED",
  card: "CARD",
  couldNotPrepare: "COULD_NOT_PREPARE",
  unreachable: "UNREACHABLE",
  askAgain: "ASK_AGAIN",
  again: "AGAIN",
};

// The preview's Start navigates.
const router = vi.hoisted(() => ({ push: vi.fn() }));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: router.push, replace: vi.fn(), back: vi.fn() }),
  usePathname: () => "/me/home",
}));

/** The account the /me gate let in (`GET /auth/me`). */
const ACCOUNT: MeWhoAmI = {
  userId: "learner-1",
  accountType: "individual",
  role: "student",
  emailVerified: true,
  firstName: "Tolu",
  lastName: "Adeyemi",
};

const onMe = ({ children }: { children: ReactNode }) => (
  <LearnerRouteProvider route="me">
    <MeAccountProvider value={ACCOUNT}>{children}</MeAccountProvider>
  </LearnerRouteProvider>
);

/** The dashboard as a /me account reads it: no `assignments` key at all. */
function meDashboard(
  recentProgress: DashboardProgressRow[] = [],
  nextWork: LearningWork | null = null,
) {
  return {
    data: {
      student: { id: "learner-1", firstName: "Tolu", ageBand: "senior_secondary" },
      recentProgress,
      nextWork,
    },
    failed: false,
    loading: false,
    refresh: vi.fn(),
  };
}

const lesson = (id: string, title: string, over: Partial<MeLesson> = {}): MeLesson => ({
  id,
  title,
  status: "completed",
  sourceType: "upload",
  segmentCount: 6,
  subject: null,
  estimatedMinutes: 12,
  createdAt: "2026-12-01T09:00:00Z",
  ...over,
});

const row = (
  lessonId: string,
  title: string,
  over: Partial<DashboardProgressRow> = {},
): DashboardProgressRow => ({
  lessonId,
  title,
  status: "in_progress",
  segmentPosition: 2,
  segmentCount: 6,
  updatedAt: "2026-12-03T10:00:00Z",
  completedAt: null,
  subject: null,
  ...over,
});

const NEVER_LINE = "Upload something to study and your first lesson appears here.";

function renderOnMe(lead?: ReactNode) {
  return render(<HomeDashboard lead={lead} />, { wrapper: onMe });
}

/** Past the hydration gate, and the lessons read answered. */
async function settled() {
  await waitFor(() => expect(calls.lessons).toHaveBeenCalled());
  await screen.findByRole("heading", { level: 1 });
}

beforeEach(() => {
  vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new Error("no network")));
  for (const call of Object.values(calls)) call.mockReset();
  calls.assignments.mockResolvedValue([]);
  calls.warmUp.mockResolvedValue({ dimension: "wmc" });
  calls.dueConcepts.mockResolvedValue({ concepts: [] });
  calls.usersMe.mockRejectedValue(new Error("refused"));
  dashboard.useStudentDashboard.mockReset();
  router.push.mockReset();
  clearSession();
  setSession({
    token: "tok-me",
    expiresAt: new Date(Date.now() + 60 * 60 * 1000).toISOString(),
    userId: "learner-1",
    role: "student",
  });
  window.localStorage.clear();
  // Home as the frame draws it, with upload worded. The first block below
  // takes the words away.
  words.current = RULED;
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  clearSession();
  words.current = UNRULED;
});

describe("the upload's words these tests stand in", () => {
  it("are ruled when every slot is worded, and not when none is", () => {
    expect(uploadIsRuled(RULED)).toBe(true);
    expect(uploadIsRuled(UNRULED)).toBe(false);
  });
});

describe("Home on /me while upload has no words (ME-D1, ME-C5)", () => {
  beforeEach(() => {
    words.current = UNRULED;
  });

  it("never: draws no line at all, so the learner is not told to upload with nowhere to upload", async () => {
    // Upload is worded (M10), so this is the hold kept for a word ever
    // withdrawn: while any word the upload needs is missing, its entry is not
    // drawn and `/me/upload` is a 404, and the line goes with them.
    dashboard.useStudentDashboard.mockReturnValue(meDashboard());
    calls.lessons.mockResolvedValue([]);
    renderOnMe(<p>From the page</p>);
    await settled();

    expect(screen.queryByText(NEVER_LINE)).toBeNull();
    // Nothing stands in the line's place: the page's lead is the last thing.
    expect(screen.getByText("From the page").nextElementSibling).toBeNull();
    expect(document.body.textContent).not.toMatch(/upload|teacher/i);
    expect(screen.queryByRole("region", { name: "Today's lessons" })).toBeNull();
  });
});

describe("Home on /me: what it asks", () => {
  it("makes none of the calls a /me account is refused", async () => {
    dashboard.useStudentDashboard.mockReturnValue(
      meDashboard([], {
        lessonId: "lesson-a",
        conceptId: "concept-1",
        conceptName: "Osmosis",
        segmentId: null,
        segmentPosition: 0,
        kind: "review",
      }),
    );
    calls.lessons.mockResolvedValue([lesson("lesson-a", "Cell Biology")]);
    renderOnMe();
    await settled();

    expect(calls.assignments).not.toHaveBeenCalled();
    expect(calls.warmUp).not.toHaveBeenCalled();
    expect(calls.dueConcepts).not.toHaveBeenCalled();
    expect(calls.usersMe).not.toHaveBeenCalled();
  });

  it("draws no review card, whatever the engine names next (review waits on its routes)", async () => {
    dashboard.useStudentDashboard.mockReturnValue(
      meDashboard([], {
        lessonId: "lesson-a",
        conceptId: "concept-1",
        conceptName: "Osmosis",
        segmentId: null,
        segmentPosition: 0,
        kind: "review",
      }),
    );
    calls.lessons.mockResolvedValue([lesson("lesson-a", "Cell Biology")]);
    renderOnMe();
    await settled();

    expect(screen.queryByText(/ready for a quick review/i)).toBeNull();
    expect(screen.queryByText("Osmosis")).toBeNull();
  });

  it("greets the learner by the name the account the gate let in holds", async () => {
    dashboard.useStudentDashboard.mockReturnValue(meDashboard());
    calls.lessons.mockResolvedValue([]);
    renderOnMe();
    await settled();

    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("Welcome back, Tolu");
  });
});

describe("Home on /me: its four states", () => {
  it("never: says /me's line when the learner has nothing yet, and never the school's", async () => {
    dashboard.useStudentDashboard.mockReturnValue(meDashboard());
    calls.lessons.mockResolvedValue([]);
    renderOnMe();

    expect(await screen.findByText(NEVER_LINE)).toBeTruthy();
    expect(screen.queryByText(/teacher/i)).toBeNull();
    expect(screen.queryByRole("heading", { name: "Today's lessons" })).toBeNull();
  });

  it("in progress: the lesson stepped away from waits on the card, and opens in /me's player", async () => {
    dashboard.useStudentDashboard.mockReturnValue(
      meDashboard([row("lesson-a", "Cell Biology", { subject: "Biology" })]),
    );
    calls.lessons.mockResolvedValue([lesson("lesson-a", "Cell Biology", { subject: "Biology" })]);
    renderOnMe();
    await settled();

    const card = screen.getByRole("region", { name: /Here when you.re ready/ });
    const link = within(card).getByRole("link");
    expect(link.getAttribute("href")).toBe("/me/lessons/lesson-a");
    expect(link.textContent).toContain("Cell Biology");
    expect(link.textContent).toContain("Biology");
    expect(screen.queryByText(NEVER_LINE)).toBeNull();
  });

  it("outstanding: ready lessons not yet started are Today's lessons, and only they count as ready; failed ones stay off", async () => {
    dashboard.useStudentDashboard.mockReturnValue(meDashboard());
    calls.lessons.mockResolvedValue([
      lesson("lesson-b", "Osmosis"),
      lesson("lesson-c", "Photosynthesis", { status: "processing" }),
      lesson("lesson-d", "Respiration", { status: "failed", failureReason: "We could not prepare this." }),
      lesson("lesson-e", "Enzymes", { status: "completed_with_review" }),
      lesson("lesson-f", "Diffusion", { status: "pending" }),
    ]);
    renderOnMe();

    const today = await screen.findByRole("region", { name: "Today's lessons" });
    // Two can be opened. The two still being prepared are on the list too
    // (below), and not counted: they are not ready.
    expect(within(today).getByText("2 ready")).toBeTruthy();
    expect(within(today).getByRole("button", { name: /Osmosis/ })).toBeTruthy();
    expect(within(today).getByRole("button", { name: /Enzymes/ })).toBeTruthy();
    // One that could not be prepared stays off until ME-D11 draws it.
    expect(screen.queryByText("Respiration")).toBeNull();
    expect(screen.queryByText(NEVER_LINE)).toBeNull();
  });

  it("outstanding: a card opens the library's preview, whose Start opens the lesson in /me's player", async () => {
    dashboard.useStudentDashboard.mockReturnValue(meDashboard());
    calls.lessons.mockResolvedValue([
      lesson("lesson-b", "Osmosis", { subject: "Biology", description: "How water crosses a membrane." }),
    ]);
    renderOnMe();

    const today = await screen.findByRole("region", { name: "Today's lessons" });
    fireEvent.click(within(today).getByRole("button", { name: /Osmosis/ }));
    const sheet = await screen.findByRole("dialog");
    expect(within(sheet).getByText("How water crosses a membrane.")).toBeTruthy();

    fireEvent.click(within(sheet).getByRole("button", { name: "Start" }));
    expect(router.push).toHaveBeenCalledWith("/me/lessons/lesson-b");
  });

  it("finished: everything done draws no note, no card and no list", async () => {
    dashboard.useStudentDashboard.mockReturnValue(
      meDashboard([
        row("lesson-a", "Cell Biology", { status: "completed", completedAt: "2026-12-03T11:00:00Z" }),
      ]),
    );
    calls.lessons.mockResolvedValue([lesson("lesson-a", "Cell Biology")]);
    renderOnMe();
    await settled();

    expect(screen.queryByText(NEVER_LINE)).toBeNull();
    expect(screen.queryByText(/caught up/i)).toBeNull();
    expect(screen.queryByRole("region", { name: /Here when you.re ready/ })).toBeNull();
    expect(screen.queryByRole("region", { name: "Today's lessons" })).toBeNull();
  });
});

describe("Home on /me: what other lanes put on it", () => {
  it("draws what the page leads with above the lessons, in every state", async () => {
    // The admin lane's consent card and the teacher lane's upload entry reach
    // Home this way (plan D), so neither lane edits Home to place its own.
    dashboard.useStudentDashboard.mockReturnValue(meDashboard());
    calls.lessons.mockResolvedValue([]);
    renderOnMe(<p>From the page</p>);

    const note = await screen.findByText(NEVER_LINE);
    const lead = screen.getByText("From the page");
    expect(lead.compareDocumentPosition(note) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });
});

describe("Home on /me: only what is known", () => {
  it("never lists as new a lesson it cannot tell was untouched", async () => {
    // The dashboard carries the learner's most recent progress rows only. A
    // lesson made after the oldest of them, with no row, cannot have been
    // started: any row of its would be newer than that one, and listed. A
    // lesson made before it might have a row the dashboard leaves out.
    dashboard.useStudentDashboard.mockReturnValue(
      meDashboard([row("lesson-a", "Cell Biology", { updatedAt: "2026-12-03T10:00:00Z" })]),
    );
    calls.lessons.mockResolvedValue([
      lesson("lesson-new", "New Notes", { createdAt: "2026-12-03T12:00:00Z" }),
      lesson("lesson-a", "Cell Biology", { createdAt: "2026-12-01T09:00:00Z" }),
      lesson("lesson-old", "Old Notes", { createdAt: "2026-11-20T09:00:00Z" }),
    ]);
    renderOnMe();

    const today = await screen.findByRole("region", { name: "Today's lessons" });
    expect(within(today).getByRole("button", { name: /New Notes/ })).toBeTruthy();
    expect(within(today).queryByRole("button", { name: /Old Notes/ })).toBeNull();
    expect(within(today).queryByRole("button", { name: /Cell Biology/ })).toBeNull();
  });

  it("claims nothing is there when the lessons cannot be read, and still shows the lesson waiting", async () => {
    dashboard.useStudentDashboard.mockReturnValue(meDashboard([row("lesson-a", "Cell Biology")]));
    calls.lessons.mockRejectedValue(new Error("no network"));
    renderOnMe();
    await settled();

    expect(screen.getByRole("region", { name: /Here when you.re ready/ })).toBeTruthy();
    expect(screen.queryByText(NEVER_LINE)).toBeNull();
    expect(screen.queryByRole("region", { name: "Today's lessons" })).toBeNull();
  });

  it("keeps the learner's name when the dashboard cannot be read", async () => {
    dashboard.useStudentDashboard.mockReturnValue({
      data: null,
      failed: true,
      loading: false,
      refresh: vi.fn(),
    });
    calls.lessons.mockResolvedValue([]);
    renderOnMe();

    expect(await screen.findByText(/couldn.t load your lessons/i)).toBeTruthy();
    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("Welcome back, Tolu");
    expect(calls.warmUp).not.toHaveBeenCalled();
  });
});

describe("Home on /me: the lesson's own progress (ME-K18)", () => {
  // The dashboard's rows prove only that recent lessons were touched. Since
  // ME-K18 each lesson carries where the learner is with it, so Today's
  // lessons can be every lesson not started, however old.
  const recent = () =>
    dashboard.useStudentDashboard.mockReturnValue(
      meDashboard([row("lesson-a", "Cell Biology", { updatedAt: "2026-12-03T10:00:00Z" })]),
    );

  it("lists a lesson the server says is not started, however long ago it was made", async () => {
    recent();
    calls.lessons.mockResolvedValue([
      lesson("lesson-a", "Cell Biology", { progress: { status: "in_progress" } }),
      lesson("lesson-old", "Old Notes", {
        createdAt: "2026-11-20T09:00:00Z",
        progress: { status: "not_started" },
      }),
    ]);
    renderOnMe();

    const today = await screen.findByRole("region", { name: "Today's lessons" });
    expect(within(today).getByRole("button", { name: /Old Notes/ })).toBeTruthy();
  });

  it("leaves off a lesson the server says is under way or finished, even with no row on the dashboard", async () => {
    recent();
    calls.lessons.mockResolvedValue([
      lesson("lesson-going", "Going Notes", {
        createdAt: "2026-12-03T12:00:00Z",
        progress: { status: "in_progress" },
      }),
      lesson("lesson-done", "Done Notes", {
        createdAt: "2026-12-03T12:00:00Z",
        progress: { status: "completed", completedAt: "2026-12-03T13:00:00Z" },
      }),
      lesson("lesson-new", "New Notes", {
        createdAt: "2026-12-03T12:00:00Z",
        progress: { status: "not_started" },
      }),
    ]);
    renderOnMe();

    const today = await screen.findByRole("region", { name: "Today's lessons" });
    expect(within(today).getByRole("button", { name: /New Notes/ })).toBeTruthy();
    expect(within(today).queryByRole("button", { name: /Going Notes/ })).toBeNull();
    expect(within(today).queryByRole("button", { name: /Done Notes/ })).toBeNull();
  });

  it("leaves off a lesson whose progress says not started while the dashboard has a row for it", async () => {
    // The two disagree, so it is not offered as new: missing is better than
    // untrue (Lydia, 4 Nov).
    recent();
    calls.lessons.mockResolvedValue([
      lesson("lesson-a", "Cell Biology", { progress: { status: "not_started" } }),
      lesson("lesson-new", "New Notes", {
        createdAt: "2026-12-03T12:00:00Z",
        progress: { status: "not_started" },
      }),
    ]);
    renderOnMe();

    const today = await screen.findByRole("region", { name: "Today's lessons" });
    expect(within(today).getByRole("button", { name: /New Notes/ })).toBeTruthy();
    expect(within(today).queryByRole("button", { name: /Cell Biology/ })).toBeNull();
  });

  it("keeps to what the dashboard proves when a status is one it does not know", async () => {
    recent();
    calls.lessons.mockResolvedValue([
      lesson("lesson-old", "Old Notes", {
        createdAt: "2026-11-20T09:00:00Z",
        progress: { status: "paused" as never },
      }),
      lesson("lesson-new", "New Notes", { createdAt: "2026-12-03T12:00:00Z" }),
    ]);
    renderOnMe();

    const today = await screen.findByRole("region", { name: "Today's lessons" });
    expect(within(today).getByRole("button", { name: /New Notes/ })).toBeTruthy();
    expect(within(today).queryByRole("button", { name: /Old Notes/ })).toBeNull();
  });

  it("lists one still being prepared that the server says is not started, however old", async () => {
    recent();
    calls.lessons.mockResolvedValue([
      lesson("lesson-old", "Old Notes", {
        status: "processing",
        createdAt: "2026-11-20T09:00:00Z",
        progress: { status: "not_started" },
      }),
    ]);
    renderOnMe();

    // Its card, with the card's word where the time goes, as for a new one.
    const today = await screen.findByRole("region", { name: "Today's lessons" });
    expect(within(today).getByText("Old Notes")).toBeTruthy();
  });
});

describe("Home on /me: a lesson still being prepared (Lydia, 8 Dec, M10)", () => {
  /** The cards Today's lessons draws for lessons still being prepared. */
  const preparing = (today: HTMLElement) => [
    ...today.querySelectorAll<HTMLElement>("[data-lesson-preparing]"),
  ];

  it("is its card in Today's lessons, with the card's word where the time goes", async () => {
    dashboard.useStudentDashboard.mockReturnValue(meDashboard());
    calls.lessons.mockResolvedValue([
      lesson("lesson-c", "Photosynthesis", { status: "processing" }),
      lesson("lesson-f", "Diffusion", { status: "pending" }),
      lesson("lesson-b", "Osmosis"),
    ]);
    renderOnMe();

    const today = await screen.findByRole("region", { name: "Today's lessons" });
    // The title and the card's word, in the server's order, and no time: the
    // fixture's "About 12 min" is not the lesson's until it is prepared.
    expect(preparing(today).map((card) => card.textContent)).toEqual([
      "PhotosynthesisCARD",
      "DiffusionCARD",
    ]);
    expect(within(today).getByRole("button", { name: /Osmosis/ })).toBeTruthy();
  });

  it("becomes the lesson once it is prepared, without the page reopening", async () => {
    // Home reads the list again on the upload's interval while anything is
    // being prepared, so the card never says "Being prepared" of a lesson
    // that is ready (an untrue state, Lydia, 4 Nov).
    vi.useFakeTimers({ shouldAdvanceTime: true });
    try {
      dashboard.useStudentDashboard.mockReturnValue(meDashboard());
      calls.lessons
        .mockResolvedValueOnce([lesson("lesson-c", "Photosynthesis", { status: "processing" })])
        .mockResolvedValue([lesson("lesson-c", "Photosynthesis")]);
      renderOnMe();

      const before = await screen.findByRole("region", { name: "Today's lessons" });
      expect(preparing(before)).toHaveLength(1);

      await act(async () => {
        await vi.advanceTimersByTimeAsync(POLL_MS);
      });

      const after = screen.getByRole("region", { name: "Today's lessons" });
      expect(preparing(after)).toHaveLength(0);
      expect(within(after).getByRole("button", { name: /Photosynthesis/ })).toBeTruthy();
      expect(within(after).getByText("1 ready")).toBeTruthy();
    } finally {
      vi.useRealTimers();
    }
  });

  it("does not open: there is nothing to open yet", async () => {
    dashboard.useStudentDashboard.mockReturnValue(meDashboard());
    calls.lessons.mockResolvedValue([lesson("lesson-c", "Photosynthesis", { status: "processing" })]);
    renderOnMe();

    const today = await screen.findByRole("region", { name: "Today's lessons" });
    expect(within(today).queryByRole("button")).toBeNull();
    expect(within(today).queryByRole("link")).toBeNull();
    fireEvent.click(within(today).getByText("Photosynthesis"));
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(router.push).not.toHaveBeenCalled();
  });

  it("alone: no count, since nothing is ready, and no never line, since it is a lesson", async () => {
    dashboard.useStudentDashboard.mockReturnValue(meDashboard());
    calls.lessons.mockResolvedValue([lesson("lesson-c", "Photosynthesis", { status: "processing" })]);
    renderOnMe();

    const today = await screen.findByRole("region", { name: "Today's lessons" });
    expect(preparing(today)).toHaveLength(1);
    expect(within(today).queryByText(/ready/)).toBeNull();
    expect(screen.queryByText(NEVER_LINE)).toBeNull();
  });

  it("is listed only when it is certainly not started, as a ready one is", async () => {
    dashboard.useStudentDashboard.mockReturnValue(
      meDashboard([row("lesson-a", "Cell Biology", { updatedAt: "2026-12-03T10:00:00Z" })]),
    );
    calls.lessons.mockResolvedValue([
      lesson("lesson-new", "New Notes", { status: "processing", createdAt: "2026-12-03T12:00:00Z" }),
      lesson("lesson-old", "Old Notes", { status: "processing", createdAt: "2026-11-20T09:00:00Z" }),
    ]);
    renderOnMe();

    const today = await screen.findByRole("region", { name: "Today's lessons" });
    expect(within(today).getByText("New Notes")).toBeTruthy();
    expect(screen.queryByText("Old Notes")).toBeNull();
  });

  it("stays off while its card has no word, and Home says nothing in its place", async () => {
    words.current = { ...RULED, card: null };
    dashboard.useStudentDashboard.mockReturnValue(meDashboard());
    calls.lessons.mockResolvedValue([lesson("lesson-c", "Photosynthesis", { status: "processing" })]);
    renderOnMe();
    await settled();

    expect(screen.queryByText("Photosynthesis")).toBeNull();
    expect(screen.queryByText(NEVER_LINE)).toBeNull();
    expect(screen.queryByRole("region", { name: "Today's lessons" })).toBeNull();
  });

  it("stays off beside a ready one while its card has no word, and is not counted", async () => {
    words.current = { ...RULED, card: null };
    dashboard.useStudentDashboard.mockReturnValue(meDashboard());
    calls.lessons.mockResolvedValue([
      lesson("lesson-c", "Photosynthesis", { status: "processing" }),
      lesson("lesson-b", "Osmosis"),
    ]);
    renderOnMe();

    const today = await screen.findByRole("region", { name: "Today's lessons" });
    expect(within(today).getByText("1 ready")).toBeTruthy();
    expect(screen.queryByText("Photosynthesis")).toBeNull();
  });
});
