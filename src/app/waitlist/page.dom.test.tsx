import { afterEach, describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";

const reach = vi.hoisted(() => ({ open: true, to: [] as string[] }));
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
  // Next's redirect throws to end the render; so does this one.
  redirect: (to: string) => {
    reach.to.push(to);
    throw new Error(`redirect ${to}`);
  },
  notFound: () => {
    throw new Error("404");
  },
}));
vi.mock("@/components/me/forms/FormSlot", () => ({
  FormSlot: ({ screen }: { screen: string }) => <div data-testid="form-slot" data-screen={screen} />,
}));

import WaitlistPage, { metadata } from "./page";
import { ME_WAITLIST_REACHABLE } from "@/lib/api/me/forms";

afterEach(() => {
  reach.open = true;
  reach.to = [];
});

describe("/waitlist", () => {
  it("is reachable now, before /me opens, drawn by the Form Slot as screen waitlist", async () => {
    const real = await vi.importActual<typeof import("@/lib/api/me/forms")>("@/lib/api/me/forms");
    expect(real.ME_WAITLIST_REACHABLE).toBe(true);
    expect(ME_WAITLIST_REACHABLE).toBe(true);
    render(<WaitlistPage />);
    expect(screen.getByTestId("form-slot")).toHaveAttribute("data-screen", "waitlist");
    expect(reach.to).toEqual([]);
  });

  it("redirects to /me once the switch is off at launch (waitlist/README.md)", () => {
    reach.open = false;
    // Called directly: a render would retry the throw.
    expect(() => WaitlistPage()).toThrow("redirect /me");
    expect(reach.to).toEqual(["/me"]);
  });

  it("is titled for its tab, and kept out of search", () => {
    expect(metadata.title).toBe("Join the waitlist - Nevo");
    expect(metadata.robots).toEqual({ index: false, follow: false });
  });
});
