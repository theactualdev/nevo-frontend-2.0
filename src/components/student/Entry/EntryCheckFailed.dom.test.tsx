import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
} from "@testing-library/react";
import { afterRetry, EntryCheckFailed } from "./EntryCheckFailed";

/**
 * D69: "A check that cannot complete must not leave the door open." A child
 * whose consent could not be read at a sign-in door is held here - on frame
 * 28's offline state when the device is offline, its generic error otherwise -
 * with a way to try again, and no way into the app past the check.
 */

const { replace, push, signOut, studentDestination } = vi.hoisted(() => ({
  replace: vi.fn(),
  push: vi.fn(),
  signOut: vi.fn(),
  studentDestination: vi.fn(),
}));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ replace, push, back: vi.fn() }),
}));
vi.mock("@/hooks", () => ({ useAuth: () => ({ signOut }) }));
vi.mock("@/lib/auth/entryGate", () => ({ studentDestination }));

const LESSON = "/student/lessons/frac-3";
const STILL_UNCHECKED = `/student/unchecked?next=${encodeURIComponent(LESSON)}`;

let online: ReturnType<typeof vi.spyOn>;

beforeEach(() => {
  replace.mockReset();
  push.mockReset();
  signOut.mockReset();
  studentDestination.mockReset();
  online = vi.spyOn(navigator, "onLine", "get").mockReturnValue(true);
});

afterEach(() => {
  cleanup();
  online.mockRestore();
});

describe("the state it holds a child on", () => {
  it("is frame 28's generic error when the device is online", () => {
    render(<EntryCheckFailed next={LESSON} />);

    expect(
      screen.getByRole("heading", { name: "Something went wrong" }),
    ).toBeInTheDocument();
    expect(
      screen.getByText("This didn't load. Nothing you did caused it."),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Try again" }),
    ).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Go back" })).toBeInTheDocument();
  });

  it("is frame 28's offline state when it is not, less what is not true here", () => {
    online.mockReturnValue(false);
    render(<EntryCheckFailed next={LESSON} />);

    expect(
      screen.getByRole("heading", { name: "You're offline" }),
    ).toBeInTheDocument();
    expect(
      screen.getByText("No internet connection right now."),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Try again" }),
    ).toBeInTheDocument();
    // "See saved lessons" is a door past the check, and nothing says
    // anything was saved.
    expect(screen.queryByRole("button", { name: /saved lessons/i })).toBeNull();
    expect(document.body.textContent).not.toMatch(/saved/i);
  });

  it("is not the Welcome's couldn't set things up, and says nothing about consent", () => {
    render(<EntryCheckFailed next={LESSON} />);

    expect(document.body.textContent).not.toMatch(
      /set things up|consent|parent|permission/i,
    );
  });
});

describe("Try again", () => {
  it("reads consent again and goes where the answer says", async () => {
    studentDestination.mockResolvedValue(LESSON);
    render(<EntryCheckFailed next={LESSON} />);

    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    });

    expect(studentDestination).toHaveBeenCalledWith(LESSON);
    expect(replace).toHaveBeenCalledWith(LESSON);
  });

  it("goes to the hold the answer names, for a held child", async () => {
    studentDestination.mockResolvedValue("/student/unavailable");
    render(<EntryCheckFailed next={LESSON} />);

    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    });

    expect(replace).toHaveBeenCalledWith("/student/unavailable");
  });

  /*
   * BACKLOG 27 AND 28: the read on its way shows. Try again takes the
   * button's own loading state, online and offline, and comes back when the
   * answer is in - a button that changed nothing looked inert.
   */
  it.each([
    ["online", true],
    ["offline", false],
  ])("shows its read on its way, %s, and is pressable again once it answers", async (_, isOnline) => {
    online.mockReturnValue(isOnline);
    let answer: (to: string) => void = () => {};
    studentDestination.mockImplementation(
      () => new Promise<string>((resolve) => (answer = resolve)),
    );
    render(<EntryCheckFailed next={LESSON} />);
    const tryAgain = screen.getByRole("button", { name: "Try again" });

    fireEvent.click(tryAgain);

    expect(tryAgain).toBeDisabled();
    expect(tryAgain).toHaveAttribute("aria-busy", "true");
    fireEvent.click(tryAgain);
    expect(studentDestination).toHaveBeenCalledTimes(1);

    await act(async () => {
      answer(STILL_UNCHECKED);
    });

    expect(tryAgain).toBeEnabled();
    expect(tryAgain).not.toHaveAttribute("aria-busy");
  });

  it("stays, and can be pressed again, when the read fails again", async () => {
    studentDestination.mockResolvedValue(STILL_UNCHECKED);
    render(<EntryCheckFailed next={LESSON} />);

    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    });
    expect(replace).not.toHaveBeenCalled();

    studentDestination.mockResolvedValue(LESSON);
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    });
    expect(replace).toHaveBeenCalledWith(LESSON);
  });
});

describe("Sign in another way, offline (Lydia, 26 Oct #3)", () => {
  /*
   * "Both screens need a way forward: try again, or sign in another way. No
   * screen in Nevo leaves someone with only the browser's back button."
   */
  it("sits under Try again, and signs the child out to the door", () => {
    online.mockReturnValue(false);
    render(<EntryCheckFailed next={LESSON} />);

    const retry = screen.getByRole("button", { name: "Try again" });
    const another = screen.getByRole("button", { name: "Sign in another way" });
    expect(
      retry.compareDocumentPosition(another) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();

    fireEvent.click(another);

    expect(signOut).toHaveBeenCalledTimes(1);
    expect(push).not.toHaveBeenCalled();
    expect(replace).not.toHaveBeenCalled();
    expect(studentDestination).not.toHaveBeenCalled();
  });
});

describe("Go back", () => {
  it("signs the child out to the door, never into the app", () => {
    render(<EntryCheckFailed next={LESSON} />);

    fireEvent.click(screen.getByRole("button", { name: "Go back" }));

    expect(signOut).toHaveBeenCalledTimes(1);
    // Not "back" into the lessons, and not Home: both are past the check.
    expect(push).not.toHaveBeenCalled();
    expect(replace).not.toHaveBeenCalled();
  });
});

describe("afterRetry", () => {
  it("stays put on another failed read, and goes on otherwise", () => {
    expect(afterRetry(STILL_UNCHECKED)).toBeNull();
    expect(afterRetry("/student/unchecked")).toBeNull();
    expect(afterRetry(LESSON)).toBe(LESSON);
    expect(afterRetry("/student/waiting")).toBe("/student/waiting");
  });
});

/**
 * A SCREEN THAT HAS GONE NEVER NAVIGATES (the hub, 8 Nov): Back while Try
 * again is asking.
 */
describe("Back while Try again is asking", () => {
  it("moves nobody once the screen has gone", async () => {
    let land: (to: string) => void = () => {};
    studentDestination.mockReturnValue(
      new Promise((resolve) => {
        land = resolve;
      }),
    );
    const { unmount } = render(<EntryCheckFailed next={LESSON} />);
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));

    unmount(); // Back.
    await act(async () => land(LESSON));

    expect(replace).not.toHaveBeenCalled();
  });
});

/**
 * L5 (Lydia, 25 Nov): the offline screen here is frame 28's, so its Try
 * again takes the frame's trying state too - "Trying again" and the ring, at
 * full strength - as the offline full screen does.
 */
describe("Try again offline, pressed", () => {
  it("eases its press: the transition it carries names `scale`", () => {
    // Frame 28's 0.98 press is `active:scale-[0.98]`, which sets `scale` in
    // Tailwind 4. The shared Button's list names `transform` and not
    // `scale`, so the press snapped (the Hub's sweep, 9 Dec).
    online.mockReturnValue(false);
    render(<EntryCheckFailed next={LESSON} />);
    const tryAgain = screen.getByRole("button", { name: "Try again" });

    expect(tryAgain).toHaveClass("active:scale-[0.98]");
    const lists = tryAgain.className.match(/(?:^|\s)transition-\[[^\]]+\]/g) ?? [];
    expect(lists).toHaveLength(1);
    expect(lists[0]).toMatch(/[[,]scale[\],]/);
  });
});

describe("Try again offline, while it reads", () => {
  it("says Trying again with the frame's ring, not dimmed, until the read answers", async () => {
    online.mockReturnValue(false);
    let answer: (to: string) => void = () => {};
    studentDestination.mockImplementation(
      () => new Promise<string>((resolve) => (answer = resolve)),
    );
    render(<EntryCheckFailed next={LESSON} />);
    const tryAgain = screen.getByRole("button", { name: "Try again" });

    fireEvent.click(tryAgain);

    expect(tryAgain).toHaveAccessibleName("Trying again");
    expect(tryAgain.querySelector("[data-trying-ring]")).not.toBeNull();
    expect(tryAgain).toHaveClass("disabled:opacity-100", "active:bg-nevo-navy/10");

    await act(async () => {
      answer(STILL_UNCHECKED);
    });

    expect(tryAgain).toHaveAccessibleName("Try again");
  });
});
