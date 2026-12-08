import { readFileSync } from "node:fs";
import { join } from "node:path";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";

const calls = vi.hoisted(() => ({ enquire: vi.fn(), joinWaitlist: vi.fn() }));
vi.mock("@/lib/api/me/forms", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/api/me/forms")>();
  return { ...actual, meFormsApi: { enquire: calls.enquire, joinWaitlist: calls.joinWaitlist } };
});
vi.mock("@/lib/api/me/tiers", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/api/me/tiers")>();
  const tiers = { tiers: [{ key: "monthly_25", lessonsPerMonth: 25 }], purchasable: false };
  return { ...actual, meTiersApi: { tiers: () => Promise.resolve(tiers) } };
});
vi.mock("@/components/me/app/MeAccount", () => ({
  useMeAccount: () => ({ email: "ada@example.com" }),
}));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ back: vi.fn(), push: vi.fn(), replace: vi.fn() }),
  usePathname: () => "/",
}));
vi.mock("@/lib/api/clientErrors", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/api/clientErrors")>();
  return { ...actual, reportClientError: vi.fn() };
});

import { FormSlot } from "./FormSlot";

/**
 * The sent mark, for both screens (waitlist/README.md: "Navy circle, cream
 * check, one gentle scale-in"): the frame's own nevoPop - scale 0.88 to 1 and
 * opacity 0 to 1, 320ms cubic-bezier(0.22,1,0.36,1), no overshoot - and never
 * the PIN screen's nevo-pop bounce, which stays as it is.
 */

const css = readFileSync(join(process.cwd(), "src", "app", "globals.css"), "utf8").replace(/\r\n/g, "\n");
const keyframes = (name: string) =>
  new RegExp(`@keyframes ${name} \\{([\\s\\S]*?)\\n\\}`).exec(css)?.[1].replace(/\s+/g, " ").trim();

const sent = async (screenName: "waitlist" | "enquiry") => {
  render(<FormSlot screen={screenName} />);
  // The enquiry draws once the tiers it names a number from are read.
  fireEvent.change(await screen.findByLabelText("Your email"), { target: { value: "ada@example.com" } });
  fireEvent.submit(document.querySelector("form")!);
  await screen.findByRole("heading", {
    name: screenName === "waitlist" ? "You are on the list" : "Thank you, we have it",
  });
  return document.querySelector("[data-form-slot-mark]")!;
};

beforeEach(() => {
  calls.enquire.mockReset().mockResolvedValue({ status: "accepted" });
  calls.joinWaitlist.mockReset().mockResolvedValue({ status: "accepted" });
});

describe("the Form Slot's sent mark", () => {
  it.each(["waitlist", "enquiry"] as const)(
    "scales in gently on the %s screen, only where motion is welcome",
    async (name) => {
      const mark = await sent(name);
      expect(mark).toHaveClass("motion-safe:animate-nevo-scale-in", "bg-nevo-navy", "rounded-full");
      expect(String(mark.className)).not.toMatch(/animate-nevo-pop/);
      expect(String(mark.className)).not.toMatch(/(^|\s)animate-/);
    },
  );

  it("is the frame's nevoPop: 0.88 to 1 with the opacity, 320ms, the calm ease, no overshoot", () => {
    expect(css).toContain(
      "--animate-nevo-scale-in: nevo-scale-in 320ms cubic-bezier(0.22, 1, 0.36, 1) both;",
    );
    expect(keyframes("nevo-scale-in")).toBe(
      "from { transform: scale(0.88); opacity: 0; } to { transform: scale(1); opacity: 1; }",
    );
  });

  it("leaves the PIN screen's nevo-pop as it was", () => {
    expect(css).toContain("--animate-nevo-pop: nevo-pop 300ms ease-out;");
    expect(keyframes("nevo-pop")).toBe(
      "0% { transform: scale(0.4); opacity: 0; } 60% { transform: scale(1.12); } 100% { transform: scale(1); opacity: 1; }",
    );
  });
});
