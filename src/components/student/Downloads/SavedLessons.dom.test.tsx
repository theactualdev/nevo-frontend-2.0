import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import { SavedLessons } from "./SavedLessons";
import { clearSession, setSession } from "@/lib/auth/session";
import {
  holdSavedLesson,
  saveLesson,
  savedLesson,
} from "@/lib/offline/savedLessons";
import { SHELF_CHANGED } from "@/lib/offline/shelfCheck";
import { FRESH_DOWNLOAD } from "@/lib/offline/testDownload";
import { useLessonExit } from "@/components/student/Lesson/LessonExit";

/**
 * Downloads for a signed-in child: save through the offline package while
 * connected, open here without a connection, and every way out of a lesson
 * opened here comes back here rather than navigating somewhere that cannot
 * load offline. The package itself is `lessonPackage.test.ts`'s; here it is
 * what the screen does with its answer.
 */

const { downloadLesson, lessons, offlineManifest } = vi.hoisted(() => ({
  downloadLesson: vi.fn(),
  lessons: vi.fn(),
  offlineManifest: vi.fn(),
}));
vi.mock("@/lib/api/lessons", async (orig) => {
  const real = await orig<typeof import("@/lib/api/lessons")>();
  return { ...real, lessonsApi: { ...real.lessonsApi, offlineManifest } };
});
vi.mock("@/lib/offline/lessonPackage", async (orig) => ({
  ...(await orig<Record<string, unknown>>()),
  downloadLesson,
}));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), back: vi.fn() }),
  usePathname: () => "/student/downloads",
}));
vi.mock("@/hooks/useStudentLessons", () => ({ useStudentLessons: lessons }));
// The real route pulls the whole player in; what matters here is that it is
// opened in place and that its exit comes back.
vi.mock("@/components/student/Lesson/LessonRoute", () => ({
  LessonRoute: ({ lessonId }: { lessonId: string }) => {
    const exit = useLessonExit();
    return (
      <div>
        <p>Playing {lessonId}</p>
        <button type="button" onClick={() => exit("/student/dashboard")}>
          Done
        </button>
      </div>
    );
  },
}));

const lesson = (id: string, title: string) => ({ id, title, segments: [] });
const packaged = (id: string, title: string) => ({
  detail: lesson(id, title),
  sizeBytes: 1_234_567,
  includesMedia: false,
  ...FRESH_DOWNLOAD,
});

beforeEach(() => {
  window.localStorage.clear();
  setSession({
    token: "tok",
    expiresAt: new Date(Date.now() + 3600_000).toISOString(),
    userId: "ada",
    role: "student",
  });
  lessons.mockReturnValue({
    lessons: [{ id: "l1", title: "Adding fractions" }],
    live: true,
    loading: false,
    failed: false,
  });
  downloadLesson.mockReset();
  offlineManifest.mockReset();
  // Unless a test says otherwise, no row learns what it would cost - so the
  // sizes on screen are the saves' own.
  offlineManifest.mockRejectedValue(new Error("offline"));
});

afterEach(() => {
  cleanup();
  clearSession();
});

describe("saving a lesson for offline", () => {
  it("keeps the lesson on the device when the child saves it", async () => {
    downloadLesson.mockResolvedValue(packaged("l1", "Adding fractions"));
    render(<SavedLessons />);

    fireEvent.click(
      screen.getByRole("button", { name: "Save Adding fractions for offline" }),
    );

    await waitFor(() => expect(screen.getByText("Open")).toBeVisible());
    expect(downloadLesson).toHaveBeenCalledWith("l1");
    expect(savedLesson("ada", "l1")).toMatchObject({
      sizeBytes: 1_234_567,
      includesMedia: false,
    });
  });

  it("shows the size the package came with", async () => {
    downloadLesson.mockResolvedValue(packaged("l1", "Adding fractions"));
    render(<SavedLessons />);
    expect(screen.queryByText("1.2 MB")).toBeNull();

    fireEvent.click(
      screen.getByRole("button", { name: "Save Adding fractions for offline" }),
    );

    expect(await screen.findByText("1.2 MB")).toBeVisible();
  });

  it("says pictures and sound aren't saved once the manifest says so", async () => {
    downloadLesson.mockResolvedValue(packaged("l1", "Adding fractions"));
    render(<SavedLessons />);
    expect(screen.queryByText(/Pictures and sound/)).toBeNull();

    fireEvent.click(
      screen.getByRole("button", { name: "Save Adding fractions for offline" }),
    );

    expect(
      await screen.findByText(/Pictures and sound aren.t saved.$/),
    ).toBeVisible();
  });

  it("says so when it could not be saved, and claims nothing", async () => {
    downloadLesson.mockRejectedValue(new Error("500"));
    render(<SavedLessons />);

    fireEvent.click(
      screen.getByRole("button", { name: "Save Adding fractions for offline" }),
    );

    // D181, 13 Oct, verbatim: a server failure does not blame the connection.
    const said = await screen.findByText(
      "That didn't save. Try again in a moment.",
    );
    expect(said).toBeVisible();
    expect(said).toHaveAttribute("role", "status");
    expect(savedLesson("ada", "l1")).toBeNull();
    expect(screen.queryByText("Open")).toBeNull();
  });

  it("names the connection only when the browser says there is none", async () => {
    downloadLesson.mockRejectedValue(new TypeError("Failed to fetch"));
    const onLine = vi.spyOn(window.navigator, "onLine", "get");
    onLine.mockReturnValue(false);
    try {
      render(<SavedLessons />);

      fireEvent.click(
        screen.getByRole("button", { name: "Save Adding fractions for offline" }),
      );

      expect(
        await screen.findByText(
          "That lesson couldn't be saved just now. Try again when you're connected.",
        ),
      ).toBeVisible();
      expect(savedLesson("ada", "l1")).toBeNull();
    } finally {
      onLine.mockRestore();
    }
  });

});

/**
 * D211, 13 Oct: "Downloads, 'All lessons saved for offline' | Everything's
 * already saved. The last one is not blocked, it is finished. It still stays
 * pressable and still says so rather than going grey." A signed-in child's
 * bulk control used to vanish once everything was saved, so no child ever
 * met the ruled behaviour.
 */
describe("the bulk control once everything is saved", () => {
  const finished = () =>
    screen.getByRole("button", { name: "All lessons saved for offline" });

  it("stays, pressable and not grey", () => {
    saveLesson("ada", lesson("l1", "Adding fractions") as never, FRESH_DOWNLOAD);

    render(<SavedLessons />);

    expect(finished()).toBeEnabled();
    expect(finished().className).not.toMatch(/opacity|disabled/);
    expect(screen.queryByText("Save all my lessons")).toBeNull();
    expect(screen.queryByText("Everything's already saved.")).toBeNull();
  });

  it("says everything's already saved, in place, when pressed", () => {
    saveLesson("ada", lesson("l1", "Adding fractions") as never, FRESH_DOWNLOAD);
    render(<SavedLessons />);

    fireEvent.click(finished());

    const said = screen.getByText("Everything's already saved.");
    expect(said).toHaveAttribute("role", "status");
    expect(downloadLesson).not.toHaveBeenCalled();
  });

  it("still saves one more lesson after a removal", async () => {
    saveLesson("ada", lesson("l1", "Adding fractions") as never, FRESH_DOWNLOAD);
    downloadLesson.mockResolvedValue(packaged("l1", "Adding fractions"));
    render(<SavedLessons />);
    fireEvent.click(finished());

    fireEvent.click(
      screen.getByRole("button", { name: "Remove Adding fractions from this device" }),
    );

    expect(screen.queryByText("Everything's already saved.")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Save all my lessons" }));

    await waitFor(() => expect(screen.getByText("Open")).toBeVisible());
    expect(downloadLesson).toHaveBeenCalledWith("l1");
    expect(savedLesson("ada", "l1")).not.toBeNull();
    expect(finished()).toBeEnabled();
    // Finished again, but not pressed again: no line yet.
    expect(screen.queryByText("Everything's already saved.")).toBeNull();
  });

  it("claims nothing while the lesson list is still being read", () => {
    saveLesson("ada", lesson("l1", "Adding fractions") as never, FRESH_DOWNLOAD);
    lessons.mockReturnValue({ lessons: [], live: false, loading: true, failed: false });

    render(<SavedLessons />);

    expect(screen.queryByText("All lessons saved for offline")).toBeNull();
  });

  it("is not there over a failed read", () => {
    saveLesson("ada", lesson("l9", "The water cycle") as never, FRESH_DOWNLOAD);
    lessons.mockReturnValue({ lessons: [], live: true, loading: false, failed: true });

    render(<SavedLessons />);

    expect(screen.getByText("The water cycle")).toBeVisible();
    expect(screen.queryByText("All lessons saved for offline")).toBeNull();
    expect(screen.queryByText("Save all my lessons")).toBeNull();
  });
});

describe("with no connection", () => {
  it("still lists what the child saved when their lesson list cannot load", () => {
    saveLesson("ada", lesson("l9", "The water cycle") as never, {
      sizeBytes: 48_200,
      includesMedia: false,
      ...FRESH_DOWNLOAD,
    });
    lessons.mockReturnValue({ lessons: [], live: true, loading: false, failed: true });

    render(<SavedLessons />);

    expect(screen.getByText("The water cycle")).toBeVisible();
    expect(screen.getByText("Open")).toBeVisible();
    expect(screen.getByText("48 KB")).toBeVisible();
    expect(screen.getByText(/Pictures and sound aren.t saved/)).toBeVisible();
  });

  it("shows no size, and claims nothing about media, that no manifest gave", () => {
    // Saved before the package was read: the lesson, and nothing else.
    saveLesson("ada", lesson("l9", "The water cycle") as never, FRESH_DOWNLOAD);
    lessons.mockReturnValue({ lessons: [], live: true, loading: false, failed: true });

    render(<SavedLessons />);

    expect(screen.getByText("Open")).toBeVisible();
    expect(screen.queryByText(/d (KB|MB)$/)).toBeNull();
    expect(screen.queryByText(/Pictures and sound/)).toBeNull();
  });

  it("opens a saved lesson here, and comes back here when it is over", async () => {
    saveLesson("ada", lesson("l1", "Adding fractions") as never, FRESH_DOWNLOAD);
    render(<SavedLessons />);

    fireEvent.click(screen.getByText("Open"));
    expect(screen.getByText("Playing l1")).toBeVisible();

    await act(async () => {
      fireEvent.click(screen.getByText("Done"));
    });

    expect(screen.queryByText("Playing l1")).toBeNull();
    expect(screen.getByText("Adding fractions")).toBeVisible();
  });
});

/**
 * Backend B61, 5 Oct: `GET /offline-manifest` gives a lesson's size WITHOUT
 * recording a download, so the frame's size column can be on every row. It
 * costs the server a build per call, so a row asks once it is on screen and
 * not before.
 */
describe("the size on every row", () => {
  const manifest = (lessonId: string, sizeBytes?: number) => ({
    lessonId,
    version: 1,
    segmentCount: 3,
    generatedAt: "2026-10-05T10:00:00Z",
    packageUrl: `/api/v1/lessons/${lessonId}/offline-package`,
    ...(sizeBytes === undefined ? {} : { sizeBytes }),
  });

  it("shows what a lesson would cost to keep before the child saves it", async () => {
    offlineManifest.mockResolvedValue(manifest("l1", 6_000_000));

    render(<SavedLessons />);

    expect(await screen.findByText("6 MB")).toBeVisible();
    expect(offlineManifest).toHaveBeenCalledWith("l1");
    // A read, not a download: nothing was recorded or kept.
    expect(downloadLesson).not.toHaveBeenCalled();
    expect(savedLesson("ada", "l1")).toBeNull();
  });

  it("asks once per row, however often the screen redraws", async () => {
    offlineManifest.mockResolvedValue(manifest("l1", 6_000_000));

    const { rerender } = render(<SavedLessons />);
    await screen.findByText("6 MB");
    rerender(<SavedLessons />);

    expect(offlineManifest).toHaveBeenCalledTimes(1);
  });

  it("shows the kept download's own size, and asks nothing for it", () => {
    saveLesson("ada", lesson("l1", "Adding fractions") as never, {
      sizeBytes: 48_200,
      ...FRESH_DOWNLOAD,
    });

    render(<SavedLessons />);

    expect(screen.getByText("48 KB")).toBeVisible();
    expect(offlineManifest).not.toHaveBeenCalled();
  });

  it("shows no size the manifest did not measure, and none while it fails", async () => {
    lessons.mockReturnValue({
      lessons: [
        { id: "l1", title: "Adding fractions" },
        { id: "l2", title: "The water cycle" },
      ],
      live: true,
      loading: false,
      failed: false,
    });
    offlineManifest.mockImplementation((id: string) =>
      id === "l1"
        ? Promise.resolve(manifest("l1", 0))
        : Promise.reject(new Error("offline")),
    );

    render(<SavedLessons />);

    await waitFor(() => expect(offlineManifest).toHaveBeenCalledTimes(2));
    expect(screen.queryByText(/d (KB|MB)$/)).toBeNull();
  });

  it("does not ask for a row that is not on screen", () => {
    // A tablet whose browser can say what is visible: nothing has been yet.
    const observed: Element[] = [];
    vi.stubGlobal(
      "IntersectionObserver",
      class {
        observe(el: Element) {
          observed.push(el);
        }
        disconnect() {}
      },
    );
    offlineManifest.mockResolvedValue(manifest("l1", 6_000_000));

    try {
      render(<SavedLessons />);

      expect(observed).toHaveLength(1);
      expect(offlineManifest).not.toHaveBeenCalled();
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("asks for a row once it comes on screen", async () => {
    let show: (() => void) | null = null;
    vi.stubGlobal(
      "IntersectionObserver",
      class {
        constructor(cb: (e: { isIntersecting: boolean }[]) => void) {
          show = () => cb([{ isIntersecting: true }]);
        }
        observe() {}
        disconnect() {}
      },
    );
    offlineManifest.mockResolvedValue(manifest("l1", 6_000_000));

    try {
      render(<SavedLessons />);
      expect(offlineManifest).not.toHaveBeenCalled();

      act(() => show!());

      expect(await screen.findByText("6 MB")).toBeVisible();
      expect(offlineManifest).toHaveBeenCalledWith("l1");
    } finally {
      vi.unstubAllGlobals();
    }
  });
});

describe("a shared tablet", () => {
  it("does not show one child's saved lessons to another", () => {
    saveLesson("someone-else", lesson("l9", "The water cycle") as never, FRESH_DOWNLOAD);
    lessons.mockReturnValue({ lessons: [], live: true, loading: false, failed: true });

    render(<SavedLessons />);

    expect(screen.queryByText("The water cycle")).toBeNull();
  });
});

describe("a lesson list that has not answered yet", () => {
  it("does not say there is nothing to save before it knows", () => {
    lessons.mockReturnValue({ lessons: [], live: false, loading: true, failed: false });
    render(<SavedLessons />);

    expect(screen.getByRole("status", { name: "Loading" })).toBeInTheDocument();
    expect(screen.queryByText(/no lessons to save/i)).toBeNull();
    expect(screen.queryByText(/haven.t saved any lessons/i)).toBeNull();
  });
});

describe("a lesson list that could not be read, with nothing saved", () => {
  /*
   * It said only "You haven't saved any lessons on this device yet." - true,
   * and silent about the read that failed, so a child with lessons waiting
   * was told, in effect, that there was nothing here for them. Home and
   * Lessons say the read failed and offer to try again; so does this.
   */
  it("says the read failed, in Home's and Lessons' words, and offers Try again", () => {
    lessons.mockReturnValue({ lessons: [], live: true, loading: false, failed: true });
    render(<SavedLessons />);

    expect(
      screen.getByText("We couldn't load your lessons just now"),
    ).toBeVisible();
    expect(
      screen.getByText("Nothing is lost. Give it a moment and try again."),
    ).toBeVisible();
    expect(screen.getByRole("button", { name: "Try again" })).toBeVisible();
    expect(screen.queryByText(/no lessons to save/i)).toBeNull();
  });
});

/**
 * SAVED MEANS IT CAN OPEN (safety v2, Teslim 18 Nov). A copy past its expiry,
 * kept before safety v2, or held by its status check is shown as the lesson
 * with its save button, and the save says what it always says. No new words.
 */
describe("a copy the server no longer vouches for", () => {
  const offline = (on: () => Promise<void> | void) => async () => {
    const onLine = vi.spyOn(window.navigator, "onLine", "get");
    onLine.mockReturnValue(false);
    try {
      await on();
    } finally {
      onLine.mockRestore();
    }
  };

  it("keeps the download and its expiry when the child saves", async () => {
    downloadLesson.mockResolvedValue(packaged("l1", "Adding fractions"));
    render(<SavedLessons />);

    fireEvent.click(
      screen.getByRole("button", { name: "Save Adding fractions for offline" }),
    );

    await waitFor(() => expect(screen.getByText("Open")).toBeVisible());
    expect(savedLesson("ada", "l1")).toMatchObject(FRESH_DOWNLOAD);
  });

  it(
    "is not shown as saved past its expiry, and offline the save asks for a connection",
    offline(async () => {
      saveLesson("ada", lesson("l9", "The water cycle") as never, {
        ...FRESH_DOWNLOAD,
        expiresAt: "2020-01-01T00:00:00Z",
      });
      downloadLesson.mockRejectedValue(new TypeError("Failed to fetch"));
      lessons.mockReturnValue({ lessons: [], live: true, loading: false, failed: true });
      render(<SavedLessons />);

      expect(screen.getByText("The water cycle")).toBeVisible();
      expect(screen.queryByText("Open")).toBeNull();
      fireEvent.click(
        screen.getByRole("button", { name: "Save The water cycle for offline" }),
      );

      expect(
        await screen.findByText(
          "That lesson couldn't be saved just now. Try again when you're connected.",
        ),
      ).toBeVisible();
    }),
  );

  it("is not shown as saved when it was kept before safety v2", () => {
    saveLesson("ada", lesson("l1", "Adding fractions") as never);
    render(<SavedLessons />);

    expect(screen.queryByText("Open")).toBeNull();
    expect(
      screen.getByRole("button", { name: "Save Adding fractions for offline" }),
    ).toBeVisible();
  });

  it("follows the shelf check while the screen is open", async () => {
    saveLesson("ada", lesson("l1", "Adding fractions") as never, FRESH_DOWNLOAD);
    render(<SavedLessons />);
    expect(screen.getByText("Open")).toBeVisible();

    act(() => {
      holdSavedLesson("ada", "l1", "unchecked");
      window.dispatchEvent(new Event(SHELF_CHANGED));
    });

    expect(screen.queryByText("Open")).toBeNull();
    expect(
      screen.getByRole("button", { name: "Save Adding fractions for offline" }),
    ).toBeVisible();
  });
});

/**
 * SE-168 (audit 30 Nov): nothing set and nothing saved is the frame's empty
 * state (Nevo Downloads Frame, 5 Nov) - its heading, its line and its one way
 * on - and only once the list has answered.
 */
describe("with nothing set and nothing saved", () => {
  it("says the frame's Nothing to save yet, its line, and goes to the lessons", () => {
    lessons.mockReturnValue({ lessons: [], live: true, loading: false, failed: false });

    render(<SavedLessons />);

    expect(screen.getByRole("heading", { name: "Nothing to save yet" })).toBeVisible();
    expect(
      screen.getByText(
        "When your teacher sets you lessons, they show up here to save. Then you can keep them for when you're not online.",
      ),
    ).toBeVisible();
    expect(screen.getByRole("link", { name: "Go to my lessons" })).toHaveAttribute(
      "href",
      "/student/lessons",
    );
    expect(screen.queryByText("There are no lessons to save yet.")).toBeNull();
    expect(screen.queryByText(/Save a lesson while you.re connected/)).toBeNull();
    expect(screen.queryByText("Save all my lessons")).toBeNull();
  });

  it("is not said while the list is still being read, nor over a failed read", () => {
    lessons.mockReturnValue({ lessons: [], live: false, loading: true, failed: false });
    const { unmount } = render(<SavedLessons />);
    expect(screen.queryByText("Nothing to save yet")).toBeNull();
    unmount();

    lessons.mockReturnValue({ lessons: [], live: true, loading: false, failed: true });
    render(<SavedLessons />);
    expect(screen.queryByText("Nothing to save yet")).toBeNull();
  });
});
