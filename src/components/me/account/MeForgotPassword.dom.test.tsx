import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { ApiError } from "@/lib/api/client";
import { ME_FORGOT_COPY, MeForgotPassword, RESET_LINK_LIFETIME_LINE } from "./MeForgotPassword";

const { api } = vi.hoisted(() => ({ api: { get: vi.fn(), post: vi.fn() } }));

vi.mock("@/lib/api/client", async (original) => ({
  ...(await original<typeof import("@/lib/api/client")>()),
  api,
}));

const PATH = "/api/v1/auth/forgot-password";
const RECEIPT = { status: "sent", message: "If that email exists, a link is on its way.", expiresInMinutes: 60 };

const field = () => screen.getByLabelText("Email");
const type = (value: string) => fireEvent.change(field(), { target: { value } });
const send = () => fireEvent.click(screen.getByRole("button", { name: "Send the link" }));

beforeEach(() => {
  api.get.mockReset();
  api.post.mockReset();
});

describe("/me's Forgot password (frame 00a)", () => {
  it("asks for the address in the frame's words, with a way back to sign in at the top and beneath", () => {
    render(<MeForgotPassword />);
    expect(screen.getByRole("heading", { level: 1, name: "Reset your password" })).toBeInTheDocument();
    expect(screen.getByText(ME_FORGOT_COPY.sub)).toBeInTheDocument();
    expect(field()).toHaveValue("");
    expect(field()).toHaveAttribute("type", "email");
    expect(field()).toHaveAttribute("autocomplete", "email");
    expect(screen.getByRole("link", { name: "Back" })).toHaveAttribute("href", "/me/sign-in");
    expect(screen.getByRole("link", { name: "Back to sign in" })).toHaveAttribute("href", "/me/sign-in");
  });

  it("draws its top row at the one bar height, 60 (Lydia's §24, carried to the doors by the Hub 8 Dec)", () => {
    render(<MeForgotPassword />);
    const row = screen.getByRole("link", { name: "Back" }).parentElement;
    expect(row).toHaveClass("h-15");
    expect(row).not.toHaveClass("h-16");
  });

  it("sends nothing for a blank address and marks the field without a word", () => {
    render(<MeForgotPassword />);
    type("   ");
    send();
    expect(api.post).not.toHaveBeenCalled();
    expect(field()).toHaveAttribute("aria-invalid", "true");
    expect(screen.queryByRole("alert")).toBeNull();
    type("a");
    expect(field()).not.toHaveAttribute("aria-invalid");
  });

  it("sends the address once - spaces dropped, as an email field drops them - and reads it back on the sent screen without confirming an account", async () => {
    api.post.mockResolvedValue(RECEIPT);
    render(<MeForgotPassword />);
    type("  ada@example.com ");
    send();
    send();
    expect(
      await screen.findByRole("heading", { level: 1, name: "Check your email" }),
    ).toBeInTheDocument();
    expect(api.post).toHaveBeenCalledTimes(1);
    expect(api.post).toHaveBeenCalledWith(PATH, { email: "ada@example.com" });
    expect(
      screen.getByText("If that email has a Nevo account, we have sent a link to ada@example.com."),
    ).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Back to sign in" })).toHaveAttribute("href", "/me/sign-in");
    expect(screen.queryByRole("textbox")).toBeNull();
  });

  it("states no lifetime for the link while ME-K10 holds it - the frame's thirty minutes is not the server's hour", async () => {
    expect(RESET_LINK_LIFETIME_LINE).toBeNull();
    api.post.mockResolvedValue(RECEIPT);
    render(<MeForgotPassword />);
    type("ada@example.com");
    send();
    await screen.findByRole("heading", { name: "Check your email" });
    expect(screen.queryByText(/minute|hour|works for/i)).toBeNull();
  });

  it("owns a failed send - the mailer down or no network - with Try again, which sends the same address", async () => {
    api.post
      .mockRejectedValueOnce(new ApiError(503, "x", { detail: { code: "mailer_unavailable" } }))
      .mockRejectedValueOnce(new TypeError("Failed to fetch"))
      .mockResolvedValueOnce(RECEIPT);
    render(<MeForgotPassword />);
    type("ada@example.com");
    send();
    expect(await screen.findByRole("alert")).toHaveTextContent(ME_FORGOT_COPY.failed);
    expect(screen.queryByRole("heading")).toBeNull();
    expect(screen.getByRole("link", { name: "Back to sign in" })).toHaveAttribute("href", "/me/sign-in");

    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    await vi.waitFor(() => expect(api.post).toHaveBeenCalledTimes(2));
    expect(await screen.findByRole("alert")).toHaveTextContent(ME_FORGOT_COPY.failed);

    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(await screen.findByRole("heading", { name: "Check your email" })).toBeInTheDocument();
    expect(api.post.mock.calls.map(([, body]) => body)).toEqual([
      { email: "ada@example.com" },
      { email: "ada@example.com" },
      { email: "ada@example.com" },
    ]);
  });

  it("marks the field, keeping what was typed, when the server refuses the address itself", async () => {
    api.post.mockRejectedValue(new ApiError(422, "x", { detail: [{ loc: ["body", "email"] }] }));
    render(<MeForgotPassword />);
    type("not-an-address");
    send();
    await vi.waitFor(() => expect(field()).toHaveAttribute("aria-invalid", "true"));
    expect(field()).toHaveValue("not-an-address");
    expect(screen.queryByRole("alert")).toBeNull();
    expect(screen.getByRole("heading", { name: "Reset your password" })).toBeInTheDocument();
  });
});
