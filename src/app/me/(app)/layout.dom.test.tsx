import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, render, screen } from "@testing-library/react";
import { renderToStaticMarkup } from "react-dom/server";
import { useLearnerRoute } from "@/components/student/learnerRoute";
import { pauseHostsMounted } from "@/lib/auth/accountPause";
import MeAppLayout, { metadata } from "./layout";

/*
 * The gate and the shell are tested on their own (components/me/app). Here
 * they pass the page through, so what is left is what the layout itself says.
 */
vi.mock("@/components/me/app/MeGate", () => ({
  MeGate: ({ children }: { children: React.ReactNode }) => children,
}));
vi.mock("@/components/me/app/MeShell", () => ({
  MeShell: ({ children }: { children: React.ReactNode }) => children,
}));

function Route() {
  return <p>{useLearnerRoute()}</p>;
}

/**
 * /me's signed-in pages are never indexed: they sit behind sign-in, so launch
 * day leaves this line alone. The doors carry their own, in `(public)`, and
 * that is the one launch day lifts (ME-R8).
 */
describe("/me's signed-in pages", () => {
  it("are never indexed or followed", () => {
    expect(metadata.robots).toEqual({ index: false, follow: false });
  });

  it("draw the child's screens on /me's route, so they take /me's words", () => {
    render(
      <MeAppLayout>
        <Route />
      </MeAppLayout>,
    );

    expect(screen.getByText("me")).toBeTruthy();
  });

  it("hold the pause host, so a pause or a closure is shown where the learner is (28b, 28d)", () => {
    // Without one the client leaves the page for the sign-in door instead.
    const { unmount } = render(
      <MeAppLayout>
        <p>the page</p>
      </MeAppLayout>,
    );

    expect(pauseHostsMounted()).toBe(1);
    unmount();
    expect(pauseHostsMounted()).toBe(0);
  });
});

/**
 * PORTRAIT ONLY (v1), as the flow reference says for /me as for the school:
 * the rotate prompt (the Individual Learner set's Nevo Rotate Prompt, whose
 * words and sizes are the school's) covers every signed-in page while a touch
 * device is held sideways, and holds the page still underneath it.
 */
describe("/me's signed-in pages, held sideways", () => {
  const original = window.matchMedia;
  let listeners: (() => void)[] = [];
  let sideways = false;

  beforeEach(() => {
    listeners = [];
    sideways = false;
    // A `matchMedia` that can be turned, as RotateLock's own tests use.
    window.matchMedia = ((query: string) =>
      ({
        get matches() {
          return sideways;
        },
        media: query,
        onchange: null,
        addListener: () => {},
        removeListener: () => {},
        addEventListener: (_: string, fn: () => void) => listeners.push(fn),
        removeEventListener: (_: string, fn: () => void) => {
          listeners = listeners.filter((l) => l !== fn);
        },
        dispatchEvent: () => false,
      }) as unknown as MediaQueryList) as typeof window.matchMedia;
    // The "keep going sideways" choice is kept per device.
    window.localStorage.clear();
  });

  afterEach(() => {
    window.matchMedia = original;
    window.localStorage.clear();
  });

  /** Turn the device, and tell everyone watching. */
  const turn = (to: "sideways" | "upright") =>
    act(() => {
      sideways = to === "sideways";
      listeners.forEach((l) => l());
    });

  const page = () => (
    <MeAppLayout>
      <button type="button">Start</button>
    </MeAppLayout>
  );
  const prompt = () =>
    screen.getByText("Turn your device upright").closest('[role="status"]');

  it("carry the prompt before they hydrate, so it shows the instant the device turns", () => {
    expect(renderToStaticMarkup(page())).toContain("Turn your device upright");
  });

  it("are left alone while the device is upright", () => {
    render(page());

    expect(screen.getByText("Start").closest("[inert]")).toBeNull();
  });

  it("are held still under the prompt while it is turned: inert, and the prompt is not", () => {
    render(page());

    turn("sideways");

    expect(screen.getByText("Start").closest("[inert]")).not.toBeNull();
    expect(prompt()).not.toBeNull();
    expect(prompt()?.closest("[inert]")).toBeNull();
  });

  it("send focus to the prompt, and back where the learner was once upright again", () => {
    render(page());
    const start = screen.getByRole("button", { name: "Start" });
    start.focus();

    turn("sideways");
    expect(document.activeElement).toBe(prompt());

    turn("upright");
    expect(start.closest("[inert]")).toBeNull();
    expect(document.activeElement).toBe(start);
  });

  it("move no page: the lock's wrapper draws no box of its own", () => {
    // The body is a flex column and onboarding draws through `contents`, so a
    // block wrapper here would have changed how every /me page lays out.
    render(page());

    expect(screen.getByText("Start").parentElement?.className).toBe("contents");
  });
});
