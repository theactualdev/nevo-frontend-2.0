import { afterEach, describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";

const reach = vi.hoisted(() => ({ open: true }));
vi.mock("@/lib/api/me/forms", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/api/me/forms")>();
  return {
    ...actual,
    get ME_WAITLIST_REACHABLE() {
      return reach.open;
    },
  };
});
vi.mock("next/navigation", () => ({
  notFound: () => {
    throw new Error("404");
  },
}));
vi.mock("@/components/me/forms/MeWaitlist", () => ({
  MeWaitlist: () => <div data-testid="waitlist" />,
}));

import WaitlistPage, { metadata } from "./page";
import { ME_WAITLIST_REACHABLE } from "@/lib/api/me/forms";

afterEach(() => {
  reach.open = true;
});

describe("/waitlist", () => {
  it("is reachable now, before /me opens", async () => {
    const real = await vi.importActual<typeof import("@/lib/api/me/forms")>("@/lib/api/me/forms");
    expect(real.ME_WAITLIST_REACHABLE).toBe(true);
    expect(ME_WAITLIST_REACHABLE).toBe(true);
    render(<WaitlistPage />);
    expect(screen.getByTestId("waitlist")).toBeInTheDocument();
  });

  it("is a 404 once the switch is off at launch (frame 59: unreachable from anywhere)", () => {
    reach.open = false;
    // Called directly: a render would retry the throw.
    expect(() => WaitlistPage()).toThrow("404");
  });

  it("is titled for its tab, and kept out of search", () => {
    expect(metadata.title).toBe("Join the waitlist - Nevo");
    expect(metadata.robots).toEqual({ index: false, follow: false });
  });
});
