import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";

const api = vi.hoisted(() => ({ sessionAttempts: vi.fn(), correctMark: vi.fn() }));
vi.mock("@/lib/api/students", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/api/students")>();
  return { ...actual, studentsApi: { ...actual.studentsApi, ...api } };
});

import { ApiError } from "@/lib/api/client";
import { clearSession, setSession } from "@/lib/auth/session";
import type { StaffAttempt } from "@/lib/api/students";
import { SessionAnswers } from "./SessionAnswers";

/**
 * L67 (Lydia, 25 Nov, built to spec, drawn after) on S23's read: the teacher
 * sees the child's answer and the mark Nevo gave, sets the mark, and writes a
 * reason, which is required. Nothing is drawn where there is nothing to read.
 */

const attempt = (over: Partial<StaffAttempt> = {}): StaffAttempt => ({
  id: "at-1",
  questionId: "q-1",
  segmentId: "s-1",
  source: "checkpoint",
  attemptNumber: 1,
  question: {
    prompt: "What is half of 10?",
    answerType: "single_choice",
    options: [
      { value: "a", label: "5" },
      { value: "b", label: "Half of ten" },
    ],
  },
  answerKey: "a",
  answer: "b",
  nevoCorrect: false,
  correct: false,
  verificationStatus: "server_verified",
  submittedAt: "2026-12-01T09:00:00Z",
  latestOverride: null,
  ...over,
});

const read = (attempts: StaffAttempt[]) => ({ studentId: "s-42", sessionId: "se-1", lessonId: "l-1", attempts });

const show = () => render(<SessionAnswers studentId="s-42" sessionId="se-1" studentName="Amara Okafor" />);

beforeEach(() => {
  api.sessionAttempts.mockReset();
  api.correctMark.mockReset();
  clearSession();
  setSession({
    token: "tok",
    expiresAt: new Date(Date.now() + 3600_000).toISOString(),
    userId: "t-1",
    role: "teacher",
  });
});

describe("a sitting's answers (L67)", () => {
  it("show the child's answer in the question's words, and the mark Nevo gave", async () => {
    api.sessionAttempts.mockResolvedValue(read([attempt()]));
    show();

    const row = (await screen.findByText("What is half of 10?")).closest("li")!;
    expect(api.sessionAttempts).toHaveBeenCalledWith("s-42", "se-1");
    expect(row).toHaveTextContent("Amara\u2019s answer:Half of ten");
    expect(row).toHaveTextContent("The mark Nevo gave:Not right");
    expect(within(row).getByRole("button", { name: "Set the mark" })).toBeInTheDocument();
  });

  it("set the mark with a required reason, and read it back", async () => {
    api.sessionAttempts.mockResolvedValueOnce(read([attempt()]));
    api.sessionAttempts.mockResolvedValueOnce(
      read([
        attempt({
          correct: true,
          latestOverride: {
            attemptId: "at-1",
            previousCorrect: false,
            correctedTo: true,
            reason: "Half of ten is 5.",
            correctedById: "t-1",
            correctedByName: "Ms. Adeyemi",
            occurredAt: "2026-12-01T10:00:00Z",
          },
        }),
      ]),
    );
    api.correctMark.mockResolvedValue({});
    show();

    fireEvent.click(await screen.findByRole("button", { name: "Set the mark" }));
    // The other mark is the one offered; with no reason, nothing can be saved.
    expect(screen.getByRole("radio", { name: "Right" })).toBeChecked();
    expect(screen.getByRole("button", { name: "Save the mark" })).toBeDisabled();
    fireEvent.change(screen.getByRole("textbox", { name: "Reason" }), { target: { value: "Half of ten is 5." } });
    fireEvent.click(screen.getByRole("button", { name: "Save the mark" }));

    await waitFor(() =>
      expect(api.correctMark).toHaveBeenCalledWith("s-42", "at-1", { correct: true, reason: "Half of ten is 5." }),
    );
    const row = (await screen.findByText("Half of ten is 5.")).closest("li")!;
    expect(row).toHaveTextContent("The mark now:Right");
    expect(row).toHaveTextContent("Reason (Ms. Adeyemi):Half of ten is 5.");
    // What Nevo gave stays on the record beside it.
    expect(row).toHaveTextContent("The mark Nevo gave:Not right");
  });

  it("refuse a reason that says nothing", async () => {
    api.sessionAttempts.mockResolvedValue(read([attempt()]));
    show();

    fireEvent.click(await screen.findByRole("button", { name: "Set the mark" }));
    fireEvent.change(screen.getByRole("textbox", { name: "Reason" }), { target: { value: "  ok " } });
    expect(screen.getByRole("button", { name: "Save the mark" })).toBeDisabled();
  });

  it("say so when the write does not land, and change nothing", async () => {
    api.sessionAttempts.mockResolvedValue(read([attempt()]));
    api.correctMark.mockRejectedValue(new ApiError(500, "down"));
    show();

    fireEvent.click(await screen.findByRole("button", { name: "Set the mark" }));
    fireEvent.change(screen.getByRole("textbox", { name: "Reason" }), { target: { value: "It is right." } });
    fireEvent.click(screen.getByRole("button", { name: "Save the mark" }));

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "That didn\u2019t save, and nothing has changed. Try again in a moment.",
    );
    expect(screen.queryByText(/The mark now/)).toBeNull();
  });

  it("draw nothing for a sitting with no answers, or a read that is refused", async () => {
    api.sessionAttempts.mockResolvedValue(read([]));
    const { container, unmount } = show();
    await waitFor(() => expect(api.sessionAttempts).toHaveBeenCalled());
    expect(container).toBeEmptyDOMElement();
    unmount();

    api.sessionAttempts.mockRejectedValue(new ApiError(403, "no", { detail: { code: "teacher_required" } }));
    const second = show();
    await waitFor(() => expect(api.sessionAttempts).toHaveBeenCalledTimes(2));
    expect(second.container).toBeEmptyDOMElement();
  });

  it("never say a typed paper-work answer as its id", async () => {
    api.sessionAttempts.mockResolvedValue(read([attempt({ answer: { typedPaperWorkEvidenceId: "ev-9" } })]));
    show();

    const row = (await screen.findByText("What is half of 10?")).closest("li")!;
    expect(row).not.toHaveTextContent(/ev-9|answer:/);
  });
});
