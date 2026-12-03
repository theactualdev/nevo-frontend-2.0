import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, within } from "@testing-library/react";
import { ApiError } from "@/lib/api/client";
import { SIGN_IN_OURS_COPY } from "@/components/student/Auth/signInMoments";
import { heldSignUp } from "./heldSignUp";
import { isUnder18, MeSignUp } from "./MeSignUp";

const { router, register } = vi.hoisted(() => ({
  router: { push: vi.fn() },
  register: vi.fn(),
}));

vi.mock("next/navigation", () => ({ useRouter: () => router }));
vi.mock("@/lib/api/me/account", () => ({
  meAccountApi: { register },
}));

/** A tick for the tests only - the real line is Lydia's (ME-C1, ME-D6). */
const TERMS = { line: "test tick" };

function fill(values: Partial<Record<string, string>>) {
  const labels: Record<string, string> = {
    firstName: "First name",
    email: "Email",
    password: "Password",
    dateOfBirth: "Date of birth",
    guardian: "Your parent or guardian's email",
  };
  for (const [key, value] of Object.entries(values)) {
    fireEvent.change(screen.getByLabelText(labels[key]), {
      target: { value },
    });
  }
}

const ADULT = {
  firstName: "Ada",
  email: "ada@example.com",
  password: "a long passphrase",
  dateOfBirth: "1990-04-02",
};
const UNDER = { ...ADULT, dateOfBirth: "2012-04-02" };

const press = () =>
  fireEvent.click(screen.getByRole("button", { name: "Create account" }));

beforeEach(() => {
  router.push.mockReset();
  register.mockReset();
  window.sessionStorage.clear();
});
afterEach(() => {
  window.sessionStorage.clear();
});

describe("isUnder18, by the declared date of birth", () => {
  const today = new Date(2026, 11, 3);
  it("turns 18 on the birthday, not the day after", () => {
    expect(isUnder18("2008-12-04", today)).toBe(true);
    expect(isUnder18("2008-12-03", today)).toBe(false);
    expect(isUnder18("2008-11-30", today)).toBe(false);
  });
  it("knows nothing until a whole date is typed", () => {
    expect(isUnder18("", today)).toBeNull();
    expect(isUnder18("2008-12", today)).toBeNull();
  });
});

describe("/me's Registration (frame 50)", () => {
  it("draws the frame's form in its words, with the way back to signing in", () => {
    render(<MeSignUp terms={TERMS} />);
    expect(
      screen.getByRole("heading", { level: 1, name: "Create your account" }),
    ).toBeInTheDocument();
    for (const label of ["First name", "Email", "Password", "Date of birth"]) {
      expect(screen.getByLabelText(label)).toBeInTheDocument();
    }
    expect(screen.getByRole("link", { name: "I already have an account" })).toHaveAttribute(
      "href",
      "/me/sign-in",
    );
    // Nobody under 18 yet, so nobody is asked for a guardian.
    expect(screen.queryByLabelText("Your parent or guardian's email")).toBeNull();
  });

  it("asks for a guardian's email inline the moment the date of birth is under 18, and drops it again for an adult", () => {
    render(<MeSignUp terms={TERMS} />);
    fill({ dateOfBirth: UNDER.dateOfBirth });
    expect(screen.getByLabelText("Your parent or guardian's email")).toBeInTheDocument();
    expect(
      screen.getByText(/Because you are under 18, a parent or guardian needs to agree/),
    ).toBeInTheDocument();
    fill({ dateOfBirth: ADULT.dateOfBirth });
    expect(screen.queryByLabelText("Your parent or guardian's email")).toBeNull();
  });

  it("HELD: with no tick to give, a full form sends nothing - no agreement is recorded that nobody was shown", () => {
    render(<MeSignUp />);
    expect(screen.queryByRole("checkbox")).toBeNull();
    fill(ADULT);
    press();
    expect(register).not.toHaveBeenCalled();
    expect(router.push).not.toHaveBeenCalled();
  });

  it("sends nothing until the tick is given, and marks the tick", () => {
    render(<MeSignUp terms={TERMS} />);
    fill(ADULT);
    press();
    expect(register).not.toHaveBeenCalled();
    expect(screen.getByRole("checkbox")).toHaveAttribute("aria-invalid", "true");
  });

  it("marks each blank field and says nothing", () => {
    render(<MeSignUp terms={TERMS} />);
    fill({ firstName: "Ada" });
    fireEvent.click(screen.getByRole("checkbox"));
    press();
    expect(register).not.toHaveBeenCalled();
    expect(screen.getByLabelText("First name")).not.toHaveAttribute("aria-invalid");
    for (const label of ["Email", "Password", "Date of birth"]) {
      expect(screen.getByLabelText(label)).toHaveAttribute("aria-invalid", "true");
    }
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("never sends the guardian's address with the sign-up: it is held for after the code", async () => {
    register.mockResolvedValue(undefined);
    render(<MeSignUp terms={TERMS} />);
    fill({ ...UNDER, guardian: "parent@example.com" });
    fireEvent.click(screen.getByRole("checkbox"));
    press();
    await vi.waitFor(() => expect(router.push).toHaveBeenCalledWith("/me/verify"));
    expect(register).toHaveBeenCalledWith({
      firstName: "Ada",
      email: "ada@example.com",
      password: "a long passphrase",
      dateOfBirth: "2012-04-02",
      acceptTerms: true,
    });
    expect(heldSignUp()).toEqual({
      email: "ada@example.com",
      guardianContact: "parent@example.com",
    });
  });

  it("lets an under-18 sign up with the guardian's email left empty - consent gates uploading, not the account", async () => {
    register.mockResolvedValue(undefined);
    render(<MeSignUp terms={TERMS} />);
    fill(UNDER);
    fireEvent.click(screen.getByRole("checkbox"));
    press();
    await vi.waitFor(() => expect(router.push).toHaveBeenCalledWith("/me/verify"));
    expect(heldSignUp()).toEqual({ email: "ada@example.com" });
  });

  it("holds no guardian for an adult, even one typed before the date of birth changed", async () => {
    register.mockResolvedValue(undefined);
    render(<MeSignUp terms={TERMS} />);
    fill({ ...UNDER, guardian: "parent@example.com" });
    fill({ dateOfBirth: ADULT.dateOfBirth });
    fireEvent.click(screen.getByRole("checkbox"));
    press();
    await vi.waitFor(() => expect(router.push).toHaveBeenCalled());
    expect(heldSignUp()).toEqual({ email: "ada@example.com" });
  });

  it("shows the frame's working state while the account is set up", () => {
    register.mockReturnValue(new Promise(() => {}));
    render(<MeSignUp terms={TERMS} />);
    fill(ADULT);
    fireEvent.click(screen.getByRole("checkbox"));
    press();
    expect(within(screen.getByRole("status")).getByText("Setting up your account")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Create account" })).toBeNull();
  });

  it("marks the fields a 422 names, and says nothing", async () => {
    register.mockRejectedValue(
      new ApiError(422, "x", {
        detail: { errors: [{ location: ["body", "password"] }] },
      }),
    );
    render(<MeSignUp terms={TERMS} />);
    fill(ADULT);
    fireEvent.click(screen.getByRole("checkbox"));
    press();
    await screen.findByRole("button", { name: "Create account" });
    expect(screen.getByLabelText("Password")).toHaveAttribute("aria-invalid", "true");
    expect(screen.getByLabelText("Email")).not.toHaveAttribute("aria-invalid");
    expect(screen.queryByRole("alert")).toBeNull();
    expect(router.push).not.toHaveBeenCalled();
    // What was typed is still there.
    expect(screen.getByLabelText("First name")).toHaveValue("Ada");
  });

  it("owns a failure on our side in the line the doors already use", async () => {
    register.mockRejectedValue(new ApiError(0, "x"));
    render(<MeSignUp terms={TERMS} />);
    fill(ADULT);
    fireEvent.click(screen.getByRole("checkbox"));
    press();
    expect(await screen.findByRole("alert")).toHaveTextContent(SIGN_IN_OURS_COPY);
    expect(heldSignUp()).toBeNull();
  });
});
