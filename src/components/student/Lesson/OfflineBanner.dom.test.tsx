import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { OfflineBanner } from "./OfflineBanner";

/**
 * D136 (8 Oct): "nothing claims a save that has not been confirmed". The
 * lesson's offline banner still promised one - "we'll save where you got to
 * when you're back" - and a banner that shows on any drop cannot know that.
 */

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe("the lesson's offline banner", () => {
  it("says only that the device is offline: no save, and no promise the lesson keeps working (SL-004)", () => {
    vi.spyOn(navigator, "onLine", "get").mockReturnValue(false);
    render(<OfflineBanner />);

    const banner = screen.getByRole("status");
    expect(banner).toHaveTextContent(/^You're offline\.$/);
    expect(banner.textContent).not.toMatch(/sav/i);
    expect(banner.textContent).not.toMatch(/keeps working/i);
  });

  it("is not there while the device is online", () => {
    vi.spyOn(navigator, "onLine", "get").mockReturnValue(true);
    render(<OfflineBanner />);
    expect(screen.queryByRole("status")).toBeNull();
  });
});
