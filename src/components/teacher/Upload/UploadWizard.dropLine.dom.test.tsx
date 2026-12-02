import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";

const { detail, useCurrentUser, start } = vi.hoisted(() => ({
  detail: vi.fn(),
  useCurrentUser: vi.fn(),
  start: vi.fn().mockResolvedValue("staged"),
}));
vi.mock("@/lib/api/lessons", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/api/lessons")>();
  return { ...actual, lessonsApi: { ...actual.lessonsApi, detail } };
});
vi.mock("@/hooks/useCurrentUser", () => ({ useCurrentUser }));
vi.mock("@/hooks/useStagedUpload", () => ({
  useStagedUpload: () => ({
    uploadId: null,
    status: null,
    stage: null,
    structure: null,
    segments: undefined,
    failedPages: [],
    retrying: false,
    lessonTitle: null,
    failed: false,
    error: null,
    slow: false,
    start,
    retryFailedPages: vi.fn(),
    reset: vi.fn(),
  }),
}));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), prefetch: vi.fn() }),
}));

import { UploadWizard } from "./UploadWizard";
import { setSession, clearSession } from "@/lib/auth/session";

/**
 * C07 step 2's line above the drop zone, for one lesson (audit tl-c07-02,
 * Hub 1 Dec). It promised that Nevo "builds the read, listen and watch
 * versions your students can choose from" - but formats are per section and
 * media is often still being made, so the promise came out. Its first half
 * stands on its own; no words were added.
 */

beforeEach(() => {
  detail.mockReset();
  start.mockReset().mockResolvedValue("staged");
  useCurrentUser.mockReset().mockReturnValue({
    userId: "t-1",
    role: "teacher",
    name: "Amina Bello",
    initials: "AB",
    email: "amina@school.test",
    school: "Brightgate",
    subjects: [],
    photoUrl: null,
  });
  clearSession();
  window.localStorage.clear();
  setSession({
    token: "tok",
    expiresAt: new Date(Date.now() + 3600_000).toISOString(),
    userId: "t-1",
    role: "teacher",
  });
});

const toDropZone = (scope: RegExp) => {
  render(<UploadWizard />);
  fireEvent.click(screen.getByRole("button", { name: scope }));
  fireEvent.click(screen.getByRole("button", { name: /continue/i }));
};

describe("the line above the drop zone", () => {
  it("says only that Nevo reads the file, for one lesson", () => {
    toDropZone(/one lesson/i);

    expect(screen.getByText("Drop in a PDF, Word doc or slides. Nevo reads it.")).toBeInTheDocument();
  });

  it("promises no read, listen and watch versions", () => {
    toDropZone(/one lesson/i);

    expect(screen.getByText(/Drop in a PDF/)).toBeInTheDocument();
    expect(screen.queryByText(/read, listen and watch|versions your students can choose/i)).toBeNull();
  });
});
