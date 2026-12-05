import { describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import MeOnboardingPage, { metadata } from "./page";

/**
 * /me's onboarding route: where the signed-in gate and the client's doors send
 * a /me learner whose onboarding is not finished, with the page they were on
 * as `?next=`. It hands on only a /me page it would send them back to.
 */

vi.mock("@/components/student/Onboarding/OnboardingResume", () => ({
  OnboardingResume: ({ returnTo }: { returnTo?: string }) => (
    <div data-testid="resume" data-return-to={returnTo ?? "(none)"} />
  ),
}));

const LESSON = "0b6d3a4e-8f7c-4c1a-9d2e-5f6a7b8c9d0e";

const show = async (searchParams: Record<string, string | string[] | undefined>) =>
  render(await MeOnboardingPage({ searchParams: Promise.resolve(searchParams) }));

describe("/me's onboarding route", () => {
  it("has the school's onboarding title", () => {
    expect(metadata.title).toBe("Getting to know you - Nevo");
  });

  it("hands on the /me page the learner was sent from", async () => {
    await show({ next: `/me/lessons/${LESSON}` });

    expect(screen.getByTestId("resume")).toHaveAttribute("data-return-to", `/me/lessons/${LESSON}`);
  });

  it("hands on nothing that is not a /me page to go back to", async () => {
    for (const next of [
      "https://evil.example/me/home",
      "//evil.example",
      "/me/onboarding",
      "/me/sign-in",
      "/student/dashboard",
    ]) {
      const { unmount } = await show({ next });
      expect(screen.getByTestId("resume")).toHaveAttribute("data-return-to", "(none)");
      unmount();
    }
  });

  it("hands on nothing when there is no way back, or more than one", async () => {
    const { unmount } = await show({});
    expect(screen.getByTestId("resume")).toHaveAttribute("data-return-to", "(none)");
    unmount();

    await show({ next: ["/me/home", "/me/lessons"] });
    expect(screen.getByTestId("resume")).toHaveAttribute("data-return-to", "(none)");
  });
});
