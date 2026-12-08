import { describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import type { MeUploadState } from "./useMeUpload";

/**
 * UPLOAD'S COULD-NOT-PREPARE SENTENCE, WITH THE SUPPORT SWITCH ON (Lydia,
 * M10 and M31, her section 21). The approved sentence ends "send it to us and
 * we will look at it", so it is one of the five get-in-touch places the /me
 * lane's `ME_SUPPORT` draws: whole, with support@nevolearning.com under it,
 * only while somebody reads that inbox. Off, which it is until Lydia
 * confirms, the sentence is not drawn at all (uploadWords.test, MeUpload's
 * own tests).
 */
vi.mock("@/lib/api/me/support", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/api/me/support")>()),
  ME_SUPPORT: { email: "support@nevolearning.com", href: "mailto:support@nevolearning.com" },
}));

const hook = vi.hoisted(() => ({ state: { kind: "idle" } as MeUploadState }));
vi.mock("./useMeUpload", () => ({
  useMeUpload: () => ({ state: hook.state, send: vi.fn(), resume: vi.fn(), reset: vi.fn() }),
}));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ replace: vi.fn(), push: vi.fn(), back: vi.fn() }),
}));

import { MeUpload } from "./MeUpload";
import { COULD_NOT_PREPARE, ME_UPLOAD_WORDS } from "./uploadWords";

const SENTENCE =
  "Nevo could not prepare this one. Try uploading it again, and if it still does not work, send it to us and we will look at it.";
const address = () => screen.queryByRole("link", { name: "support@nevolearning.com" });
const follows = (first: Element, second: Element) =>
  Boolean(first.compareDocumentPosition(second) & Node.DOCUMENT_POSITION_FOLLOWING);

describe("could not prepare, while somebody reads support@nevolearning.com", () => {
  it("is the approved sentence, whole", () => {
    expect(COULD_NOT_PREPARE).toBe(SENTENCE);
    expect(ME_UPLOAD_WORDS.couldNotPrepare).toBe(SENTENCE);
  });

  it("draws the sentence, then the address under it, then the way on", () => {
    hook.state = { kind: "could-not-prepare" };
    render(<MeUpload />);

    const line = screen.getByText(SENTENCE);
    expect(address()).toHaveAttribute("href", "mailto:support@nevolearning.com");
    expect(follows(line, address()!)).toBe(true);
    expect(follows(address()!, screen.getByRole("button", { name: "Choose another file" }))).toBe(true);
  });

  it("names the address only where the sentence asks for it, not when Nevo could not be reached", () => {
    hook.state = { kind: "unreachable", canResume: true };
    render(<MeUpload />);

    expect(screen.getByRole("button", { name: "Try this file again" })).toBeInTheDocument();
    expect(address()).not.toBeInTheDocument();
    expect(screen.queryByText(SENTENCE)).not.toBeInTheDocument();
  });
});
