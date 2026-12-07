import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import MeLessonRouteError from "./error";

/** The lesson's boundary on /me: reported as the school's is, and back to /me. */

const reportClientError = vi.hoisted(() => vi.fn());
const push = vi.hoisted(() => vi.fn());
vi.mock("@/lib/api/clientErrors", () => ({ reportClientError }));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push }),
}));

afterEach(() => {
  cleanup();
  reportClientError.mockReset();
  push.mockReset();
  vi.restoreAllMocks();
});

describe("the /me lesson's error boundary", () => {
  it("reports what it caught once, and its way back is /me's lessons", () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const error = new Error("segment failed");
    render(<MeLessonRouteError error={error} unstable_retry={vi.fn()} />);

    expect(reportClientError).toHaveBeenCalledExactlyOnceWith(error, "student");
    expect(screen.getByText("This lesson didn't load.")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Go back" }));
    expect(push).toHaveBeenCalledExactlyOnceWith("/me/lessons");
  });
});
