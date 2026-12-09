import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { WelcomeScreen } from "./WelcomeScreen";
import {
  clearOnboardingDraft,
  getOnboardingDraft,
  mergeOnboardingDraft,
} from "@/lib/auth/onboarding";

/**
 * 01 Welcome and 02's teacher sheet, after 30 Sep (SCRUM-208): one route in,
 * two doors to it. Both reach the entry screen; the QR scan, the class code
 * and the name-and-age step they used to lead to are gone.
 */

const push = vi.hoisted(() => vi.fn());
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push, replace: vi.fn(), back: vi.fn() }),
}));

beforeEach(() => {
  push.mockReset();
  clearOnboardingDraft();
});

afterEach(() => {
  cleanup();
  clearOnboardingDraft();
});

describe("the Welcome's two doors", () => {
  it("takes \"I have a school code\" to 05 Entry", () => {
    render(<WelcomeScreen />);

    fireEvent.click(screen.getByRole("button", { name: "I have a school code" }));

    expect(push).toHaveBeenCalledWith("/student/onboarding/school");
  });

  it("opens the teacher sheet with 02's words, and one way on", () => {
    render(<WelcomeScreen />);

    fireEvent.click(
      screen.getByRole("button", { name: "I'm joining through my teacher" }),
    );

    expect(
      screen.getByText(
        "Your teacher will read out your school's code for you to type in.",
      ),
    ).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Enter the school code" }));
    expect(push).toHaveBeenCalledWith("/student/onboarding/teacher-join");
  });

  it("offers no QR scan and no class code", () => {
    render(<WelcomeScreen />);
    fireEvent.click(
      screen.getByRole("button", { name: "I'm joining through my teacher" }),
    );

    expect(document.body.textContent).not.toMatch(/QR|class code/i);
    expect(screen.queryByRole("button", { name: "Scan a QR code" })).toBeNull();
  });
});

describe("a new child at the door", () => {
  it("starts with an empty draft, not the last child's", () => {
    mergeOnboardingDraft({
      name: "Someone Else",
      ageBand: "early_primary",
      schoolCode: "K7DQ",
    });

    render(<WelcomeScreen />);

    expect(getOnboardingDraft()).toEqual({});
  });

  // Not even an empty one (19 Oct browser-storage audit): leaving 05 for the
  // Welcome left `nevo.onboarding.draft = {}` in the tab.
  it("stores no draft at all while there is nothing in it", () => {
    mergeOnboardingDraft({ name: "Someone Else" });

    render(<WelcomeScreen />);

    expect(window.sessionStorage.getItem("nevo.onboarding.draft")).toBeNull();
  });
});

/**
 * An entrance that waits with no backwards fill draws its element whole
 * through the wait, then blanks it and fades it up: a flash. Each one here
 * holds its first frame until it starts (the Hub, 9 Dec).
 */
describe("the delayed entrances", () => {
  it("hold their first frame until they start, so nothing flashes", () => {
    const { container } = render(<WelcomeScreen />);
    const delayed = container.querySelectorAll('[class*="motion-safe:delay-"]');

    expect(delayed).toHaveLength(2);
    for (const el of delayed) {
      expect(el.getAttribute("class")).toContain("motion-safe:fill-mode-both");
    }
  });
});
