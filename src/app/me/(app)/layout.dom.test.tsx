import { describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import { useLearnerRoute } from "@/components/student/learnerRoute";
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
});
