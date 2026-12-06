import { describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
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
