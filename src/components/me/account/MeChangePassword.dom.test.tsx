import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { MeChangePassword } from "./MeChangePassword";
import { ApiError } from "@/lib/api/client";

/**
 * CHANGE PASSWORD ON /ME (the Change Password frame, frame 27's sub-page).
 *
 * `POST /auth/password/change` answers a /me account since e820f78 (ME-K1).
 * One screen, both fields, one Save; the show control sits on the new
 * password and reveals that one only. Three states, as drawn: both fields, a
 * wrong current password named under that field, and updated.
 *
 * Two states the frame does not draw use words already approved for the same
 * thing: a new password under 8 characters takes sign-up's "Use at least 8
 * characters.", and a save that fails on our side the doors' "Something went
 * wrong on our side. Try again." An empty field is marked and says nothing,
 * as on sign-in (ME-C1).
 */

const auth = vi.hoisted(() => ({ changePassword: vi.fn() }));
vi.mock("@/lib/api/auth", async (orig) => {
  const actual = await orig<typeof import("@/lib/api/auth")>();
  return {
    ...actual,
    authApi: { ...actual.authApi, changePassword: auth.changePassword },
  };
});

const WRONG_CURRENT =
  "That current password is not right. Check it and try again.";

/** The server's 422 (`validation_exception_handler`), refusing one field. */
const refused422 = (field: string) =>
  new ApiError(422, "Unprocessable", {
    detail: {
      code: "validation_error",
      message: "Request validation failed.",
      errors: [
        {
          type: "string_too_short",
          location: ["body", field],
          message: "String should have at least 8 characters",
        },
      ],
    },
  });

const current = () => screen.getByLabelText("Current password") as HTMLInputElement;
const next = () => screen.getByLabelText("New password") as HTMLInputElement;
const type = (field: HTMLInputElement, value: string) =>
  fireEvent.change(field, { target: { value } });
const save = () =>
  act(async () => {
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
  });

beforeEach(() => {
  auth.changePassword.mockReset().mockResolvedValue({ status: "password_updated" });
});

afterEach(() => {
  cleanup();
});

describe("Change password on /me", () => {
  it("draws the frame's form: its heading, both fields masked, the show control and Save", () => {
    render(<MeChangePassword />);

    expect(
      screen.getByRole("heading", { level: 1, name: "Change your password" }),
    ).toBeTruthy();
    expect(current().type).toBe("password");
    expect(current().autocomplete).toBe("current-password");
    expect(next().type).toBe("password");
    expect(next().autocomplete).toBe("new-password");
    expect(screen.getByRole("button", { name: "Show password" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Save" })).toBeTruthy();
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("shows the new password, and only the new one, until it is hidden again", () => {
    render(<MeChangePassword />);

    fireEvent.click(screen.getByRole("button", { name: "Show password" }));
    expect(next().type).toBe("text");
    expect(current().type).toBe("password");

    fireEvent.click(screen.getByRole("button", { name: "Hide password" }));
    expect(next().type).toBe("password");
  });

  it("saves the two to the account and says the password is updated", async () => {
    render(<MeChangePassword />);
    type(current(), "an-old-password");
    type(next(), "a-new-password");

    await save();

    expect(auth.changePassword).toHaveBeenCalledExactlyOnceWith({
      currentPassword: "an-old-password",
      newPassword: "a-new-password",
    });
    const done = screen.getByRole("status");
    expect(done.textContent).toContain("Your password is updated");
    expect(done.textContent).toContain(
      "You'll use the new one next time you sign in.",
    );
    expect(screen.queryByLabelText("Current password")).toBeNull();
  });

  it("names a wrong current password under that field, and keeps what was typed", async () => {
    auth.changePassword.mockRejectedValue(
      new ApiError(401, "Unauthorized", {
        detail: {
          code: "current_password_incorrect",
          message: "The current password did not match.",
        },
      }),
    );
    render(<MeChangePassword />);
    type(current(), "not-my-password");
    type(next(), "a-new-password");

    await save();

    expect(screen.getByRole("alert").textContent).toBe(WRONG_CURRENT);
    expect(current().getAttribute("aria-invalid")).toBe("true");
    expect(next().getAttribute("aria-invalid")).toBeNull();
    expect(current().value).toBe("not-my-password");
    expect(next().value).toBe("a-new-password");
    // The line sits under the current password, before the new one.
    expect(
      screen.getByRole("alert").compareDocumentPosition(next()) &
        Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
  });

  it("takes a current password the server refuses as too short as not right, since no password is", async () => {
    auth.changePassword.mockRejectedValue(refused422("currentPassword"));
    render(<MeChangePassword />);
    type(current(), "short");
    type(next(), "a-new-password");

    await save();

    expect(screen.getByRole("alert").textContent).toBe(WRONG_CURRENT);
  });

  it("does not blame the current password for a 422 about anything else", async () => {
    auth.changePassword.mockRejectedValue(refused422("newPassword"));
    render(<MeChangePassword />);
    type(current(), "an-old-password");
    type(next(), "a-new-password");

    await save();

    expect(screen.getByRole("alert").textContent).toBe(
      "Something went wrong on our side. Try again.",
    );
    expect(current().getAttribute("aria-invalid")).toBeNull();
  });

  it("goes back to the form once the current password is typed again", async () => {
    auth.changePassword.mockRejectedValue(
      new ApiError(401, "Unauthorized", {
        detail: { code: "current_password_incorrect" },
      }),
    );
    render(<MeChangePassword />);
    type(current(), "not-my-password");
    type(next(), "a-new-password");
    await save();

    type(current(), "my-password");

    expect(screen.queryByRole("alert")).toBeNull();
    expect(current().getAttribute("aria-invalid")).toBeNull();
  });

  it("marks an empty field, says nothing, and sends nothing", async () => {
    render(<MeChangePassword />);

    await save();

    expect(current().getAttribute("aria-invalid")).toBe("true");
    expect(next().getAttribute("aria-invalid")).toBe("true");
    expect(screen.queryByRole("alert")).toBeNull();
    expect(auth.changePassword).not.toHaveBeenCalled();
  });

  it("says a new password needs 8 characters, in sign-up's words, and sends nothing", async () => {
    render(<MeChangePassword />);
    type(current(), "an-old-password");
    type(next(), "seven77");

    await save();

    expect(screen.getByRole("alert").textContent).toBe("Use at least 8 characters.");
    expect(next().getAttribute("aria-invalid")).toBe("true");
    expect(current().getAttribute("aria-invalid")).toBeNull();
    expect(auth.changePassword).not.toHaveBeenCalled();
  });

  it("says something went wrong on our side when the save fails otherwise, and keeps what was typed", async () => {
    auth.changePassword.mockRejectedValue(new ApiError(500, "Server error", {}));
    render(<MeChangePassword />);
    type(current(), "an-old-password");
    type(next(), "a-new-password");

    await save();

    expect(screen.getByRole("alert").textContent).toBe(
      "Something went wrong on our side. Try again.",
    );
    expect(current().getAttribute("aria-invalid")).toBeNull();
    expect(next().value).toBe("a-new-password");
  });

  it("says the same when the connection fails", async () => {
    auth.changePassword.mockRejectedValue(new TypeError("Failed to fetch"));
    render(<MeChangePassword />);
    type(current(), "an-old-password");
    type(next(), "a-new-password");

    await save();

    expect(screen.getByRole("alert").textContent).toBe(
      "Something went wrong on our side. Try again.",
    );
  });

  it("says nothing of its own when the session has ended, which the app handles", async () => {
    auth.changePassword.mockRejectedValue(
      new ApiError(401, "Unauthorized", { detail: { code: "session_expired" } }),
    );
    render(<MeChangePassword />);
    type(current(), "an-old-password");
    type(next(), "a-new-password");

    await save();

    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("sends one save at a time", async () => {
    let finish: (value: unknown) => void = () => {};
    auth.changePassword.mockReturnValue(new Promise((resolve) => (finish = resolve)));
    render(<MeChangePassword />);
    type(current(), "an-old-password");
    type(next(), "a-new-password");

    await save();
    await save();

    expect(auth.changePassword).toHaveBeenCalledOnce();
    await act(async () => finish({ status: "password_updated" }));
    expect(screen.getByRole("status").textContent).toContain(
      "Your password is updated",
    );
  });
});
