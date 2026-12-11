import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";

const { push, params, completePasswordReset, requestPasswordReset } = vi.hoisted(() => ({
  push: vi.fn(),
  params: { value: new URLSearchParams() },
  completePasswordReset: vi.fn(),
  requestPasswordReset: vi.fn(),
}));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push, replace: push, prefetch: vi.fn() }),
  useSearchParams: () => params.value,
}));
vi.mock("@/lib/api", () => ({
  authApi: { completePasswordReset, requestPasswordReset },
}));

import { ApiError } from "@/lib/api/client";
import { clearSession } from "@/lib/auth/session";

/**
 * `/reset-password?token=…` - the path the backend's reset email links to for
 * EVERY account (Teslim's /me spec, section 15). It answered 404 on
 * nevolearning.com (Hub, 25 Nov), so each test here imports the route itself:
 * on a tree without the page, every one of them fails to find it.
 */

const TOKEN = "rst_9f2c4a71e0b84d6c93a5f1e27b0c8d4e6a1f";
const HOLD_MS = 2500; // past the form's 1.6s success beat

const page = async () => (await import("@/app/reset-password/page")).default;

const fillAndSubmit = () => {
  fireEvent.change(screen.getByLabelText("Password"), { target: { value: "lessons42" } });
  fireEvent.change(screen.getByLabelText("Confirm password"), { target: { value: "lessons42" } });
  fireEvent.click(screen.getByRole("button", { name: "Save new password" }));
};

const pushedTo = async () => {
  await waitFor(() => expect(push).toHaveBeenCalled(), { timeout: HOLD_MS });
  return push.mock.calls[0][0] as string;
};

beforeEach(() => {
  push.mockReset();
  completePasswordReset.mockReset().mockResolvedValue({ status: "password_updated" });
  requestPasswordReset.mockReset().mockResolvedValue({});
  params.value = new URLSearchParams(`token=${TOKEN}`);
  clearSession();
  window.localStorage.clear();
});

afterEach(() => {
  vi.restoreAllMocks();
  clearSession();
});

describe("the link the reset email sends", () => {
  it("is a page, not a 404", async () => {
    const Page = await page();
    render(<Page />);

    expect(screen.getByText("Choose a new password")).toBeInTheDocument();
  });

  it("sets the new password with the link's token, and says so", async () => {
    const Page = await page();
    render(<Page />);
    fillAndSubmit();

    await waitFor(() =>
      expect(completePasswordReset).toHaveBeenCalledWith({ token: TOKEN, password: "lessons42" }),
    );
    expect(await screen.findByText("Password updated")).toBeInTheDocument();
  });

  it("signs in at the teacher door when the answer names no account type, not on the landing page", async () => {
    // A server before 0cc6e3a answers {"status": "password_updated"} and nothing else.
    const Page = await page();
    render(<Page />);
    fillAndSubmit();

    expect(await pushedTo()).toBe("/auth/teacher");
  });
});

describe("where the reset signs in, by the answer's accountType (ME-K19, live 0cc6e3a)", () => {
  const answering = (accountType: string) =>
    completePasswordReset.mockResolvedValue({ status: "password_updated", accountType });

  it("a /me learner's account (\"individual\") signs in at /me's door", async () => {
    answering("individual");
    const Page = await page();
    render(<Page />);
    fillAndSubmit();

    expect(await pushedTo()).toBe("/me/sign-in");
    expect(screen.getByText("Password updated")).toBeInTheDocument();
  });

  it("a school account (\"school\") signs in at the teacher door, which hands an admin on to theirs", async () => {
    answering("school");
    const Page = await page();
    render(<Page />);
    fillAndSubmit();

    expect(await pushedTo()).toBe("/auth/teacher");
  });

  it.each(["Individual", "learner", ""])(
    "any other value (%j) signs in at the teacher door: only exactly \"individual\" goes to /me's",
    async (value) => {
      answering(value);
      const Page = await page();
      render(<Page />);
      fillAndSubmit();

      expect(await pushedTo()).toBe("/auth/teacher");
    },
  );

  it("a route that names no /me door is unchanged: the teacher reset finishes on its own door, whatever the answer", async () => {
    answering("individual");
    const { TeacherPasswordReset } = await import("@/components/teacher/Auth/TeacherPasswordReset");
    render(<TeacherPasswordReset />);
    fillAndSubmit();

    expect(await pushedTo()).toBe("/auth/teacher");
  });
});

describe("a used or expired link", () => {
  it("is told the link has expired, on this path", async () => {
    // The backend's 400 for either, by its code since S20 (b9142de).
    completePasswordReset.mockRejectedValue(
      new ApiError(400, "Bad Request", {
        detail: { code: "reset_link_invalid", message: "Reset link is invalid or expired" },
      }),
    );
    const Page = await page();
    render(<Page />);
    fillAndSubmit();

    expect(await pushedTo()).toBe("/reset-password?expired=1");
  });

  it("is offered a fresh link there, asked for on this path too", async () => {
    params.value = new URLSearchParams("expired=1");
    const Page = await page();
    render(<Page />);

    expect(screen.getByText("This link has expired")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Send a new link" }));
    expect(push).toHaveBeenCalledWith("/reset-password");
  });

  it("asks for that fresh link without a role", async () => {
    params.value = new URLSearchParams();
    const Page = await page();
    render(<Page />);

    expect(screen.getByRole("heading", { name: "Reset your password" })).toBeInTheDocument();
  });
});

/**
 * "Back to sign in" went to the landing page, whose only sign-in is the admin
 * door (Olayinka, 11 Dec). Before the server has answered nothing says whose
 * account it is, so every state signs in at the teacher door.
 */
describe("every way back from the reset is a sign-in, never the landing page", () => {
  const links = () => screen.queryAllByRole("link").map((l) => l.getAttribute("href"));

  it("from the request for a fresh link", async () => {
    params.value = new URLSearchParams();
    const Page = await page();
    render(<Page />);

    expect(screen.getByRole("link", { name: /Back to sign in/ })).toHaveAttribute("href", "/auth/teacher");
    expect(links()).not.toContain("/");
  });

  it("from the expired link", async () => {
    params.value = new URLSearchParams("expired=1");
    const Page = await page();
    render(<Page />);

    expect(screen.getByRole("link", { name: /Back to sign in/ })).toHaveAttribute("href", "/auth/teacher");
    expect(links()).not.toContain("/");
  });

  it("from \"Check your inbox\"", async () => {
    params.value = new URLSearchParams();
    const Page = await page();
    render(<Page />);
    fireEvent.change(screen.getByLabelText("Email"), { target: { value: "ada@school.edu.ng" } });
    fireEvent.click(screen.getByRole("button", { name: "Send reset link" }));

    expect(await screen.findByText("Check your inbox", {}, { timeout: HOLD_MS })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /Back to sign in/ })).toHaveAttribute("href", "/auth/teacher");
    expect(links()).not.toContain("/");
  });
});

describe("a request that never reached Nevo", () => {
  it("says the password has not changed, and keeps the link", async () => {
    completePasswordReset.mockRejectedValue(new ApiError(0, "Failed to fetch"));
    const Page = await page();
    render(<Page />);
    fillAndSubmit();

    expect(await screen.findByText(/couldn.t reach Nevo just now, so your password hasn.t changed/)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Save new password" })).toBeInTheDocument();
    expect(push).not.toHaveBeenCalled();
  });
});

describe("the token", () => {
  it("is never logged or stored", async () => {
    const said = vi.fn();
    for (const level of ["log", "info", "warn", "error", "debug"] as const) {
      vi.spyOn(console, level).mockImplementation(said);
    }
    const stored = vi.spyOn(Storage.prototype, "setItem");
    completePasswordReset.mockRejectedValueOnce(new ApiError(0, "Failed to fetch"));
    const Page = await page();
    render(<Page />);
    fillAndSubmit();
    await screen.findByText(/couldn.t reach Nevo just now/);
    fillAndSubmit();
    await screen.findByText("Password updated");

    const everything = JSON.stringify([said.mock.calls, stored.mock.calls]);
    expect(everything).not.toContain(TOKEN);
  });
});

describe("a link the server could not read (S20)", () => {
  it("is the expired link too where the token was cut short (422)", async () => {
    completePasswordReset.mockRejectedValue(new ApiError(422, "Unprocessable Entity", { detail: [] }));
    const Page = await page();
    render(<Page />);
    fillAndSubmit();

    expect(await pushedTo()).toBe("/reset-password?expired=1");
  });
});
