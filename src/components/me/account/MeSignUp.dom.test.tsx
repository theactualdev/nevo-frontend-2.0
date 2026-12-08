import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { ApiError } from "@/lib/api/client";
import type { MeDoorLines } from "./doorLines";
import { heldSignUp } from "./heldSignUp";
import { isUnder18, ME_SIGN_UP_COPY as COPY, MeSignUp } from "./MeSignUp";

const { router, register } = vi.hoisted(() => ({
  router: { push: vi.fn() },
  register: vi.fn(),
}));

vi.mock("next/navigation", () => ({ useRouter: () => router }));
vi.mock("@/lib/api/me/account", () => ({
  meAccountApi: { register },
}));

/** The lines waiting on Lydia: the real, empty ones unless a test words them. */
const door = vi.hoisted(() => ({ worded: null as MeDoorLines | null }));
vi.mock("./doorLines", async (importOriginal) => {
  const real = await importOriginal<typeof import("./doorLines")>();
  return {
    ...real,
    get ME_DOOR_LINES() {
      return door.worded ?? real.ME_DOOR_LINES;
    },
  };
});

const LABELS = {
  firstName: COPY.firstName,
  email: COPY.email,
  password: COPY.password,
  dateOfBirth: COPY.dateOfBirth,
  guardian: COPY.guardian,
} as const;

function fill(values: Partial<Record<keyof typeof LABELS, string>>) {
  for (const [key, value] of Object.entries(values)) {
    fireEvent.change(screen.getByLabelText(LABELS[key as keyof typeof LABELS]), {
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
const TERMS_LINE = "I have read and agree to Nevo's Terms of Service and Privacy Policy.";

const tick = () => fireEvent.click(screen.getByRole("checkbox"));
const press = () => fireEvent.click(screen.getByRole("button", { name: COPY.create }));
/** Every ruled line on the page, in order. */
const lines = () =>
  [
    COPY.nameEmpty,
    COPY.emailEmpty,
    COPY.emailMalformed,
    COPY.passwordEmpty,
    COPY.passwordShort,
    COPY.termsUnticked,
    COPY.ours,
  ].filter((l) => screen.queryByText(l));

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
  });

  it("knows nothing until a whole date is typed", () => {
    expect(isUnder18("", today)).toBeNull();
    expect(isUnder18("2008-12", today)).toBeNull();
  });
});

describe("/me's Registration (frame 50, on the splash's lockup; ruling 16's tick and lines)", () => {
  it("draws the frame's form in its words, on the lockup, with the way to sign in", () => {
    render(<MeSignUp />);
    expect(screen.getByRole("heading", { level: 1, name: COPY.heading })).toBeInTheDocument();
    expect(screen.getByRole("img", { name: "Nevo" })).toBeInTheDocument();
    for (const label of [COPY.firstName, COPY.email, COPY.password, COPY.dateOfBirth]) {
      expect(screen.getByLabelText(label)).toBeInTheDocument();
    }
    expect(screen.getByLabelText(COPY.password)).toHaveAttribute("type", "password");
    expect(screen.getAllByLabelText(/password/i)).toHaveLength(1);
    expect(screen.getByLabelText(COPY.dateOfBirth)).toHaveAttribute("type", "date");
    expect(screen.queryByLabelText(COPY.guardian)).toBeNull();
    expect(screen.getByRole("button", { name: COPY.create })).toBeEnabled();
    expect(
      screen.getByRole("link", { name: "Already have an account? Sign in" }),
    ).toHaveAttribute("href", "/me/sign-in");
    expect(lines()).toEqual([]);
  });

  it("the tick is ruling 16's one sentence, unticked, with both titles opening in a new tab", () => {
    render(<MeSignUp />);
    const box = screen.getByRole("checkbox", { name: TERMS_LINE });
    expect(box).not.toBeChecked();
    for (const [name, href] of [
      ["Terms of Service", "/legal/terms"],
      ["Privacy Policy", "/legal/privacy"],
    ]) {
      const link = screen.getByRole("link", { name });
      expect(link).toHaveAttribute("href", href);
      expect(link).toHaveAttribute("target", "_blank");
      expect(link).toHaveAttribute("rel", "noopener noreferrer");
    }
  });

  it("asks for a guardian's email inline the moment the date of birth is under 18, and drops it again for an adult", () => {
    render(<MeSignUp />);
    fill({ dateOfBirth: UNDER.dateOfBirth });
    expect(screen.getByLabelText(COPY.guardian)).toBeInTheDocument();
    expect(screen.getByText(COPY.guardianNote)).toBeInTheDocument();
    fill({ dateOfBirth: ADULT.dateOfBirth });
    expect(screen.queryByLabelText(COPY.guardian)).toBeNull();
  });

  it("an empty form: each ruled line under its field, the date of birth marked with none (HELD), nothing sent, the first field focused", async () => {
    render(<MeSignUp />);
    press();
    expect(lines()).toEqual([COPY.nameEmpty, COPY.emailEmpty, COPY.passwordEmpty, COPY.termsUnticked]);
    expect(screen.getByLabelText(COPY.firstName)).toHaveAccessibleDescription(COPY.nameEmpty);
    expect(screen.getByLabelText(COPY.email)).toHaveAccessibleDescription(COPY.emailEmpty);
    expect(screen.getByLabelText(COPY.password)).toHaveAccessibleDescription(COPY.passwordEmpty);
    expect(screen.getByRole("checkbox")).toHaveAccessibleDescription(COPY.termsUnticked);
    const dob = screen.getByLabelText(COPY.dateOfBirth);
    expect(dob).toHaveAttribute("aria-invalid", "true");
    expect(dob).not.toHaveAttribute("aria-describedby");
    expect(screen.queryByRole("alert")).toBeNull();
    expect(register).not.toHaveBeenCalled();
    await waitFor(() => expect(screen.getByLabelText(COPY.firstName)).toHaveFocus());
  });

  it("an address that does not look complete, and a password under 8: their lines, nothing sent", () => {
    render(<MeSignUp />);
    fill({ ...ADULT, email: "ada@example", password: "seven77" });
    tick();
    press();
    expect(lines()).toEqual([COPY.emailMalformed, COPY.passwordShort]);
    expect(register).not.toHaveBeenCalled();
  });

  it("eight characters is enough, with no rule about what they are", async () => {
    register.mockResolvedValue(undefined);
    render(<MeSignUp />);
    fill({ ...ADULT, password: "aaaaaaaa" });
    tick();
    press();
    await waitFor(() => expect(register).toHaveBeenCalledTimes(1));
  });

  it("sends nothing until the tick is given, and ticking clears its line", () => {
    render(<MeSignUp />);
    fill(ADULT);
    press();
    expect(lines()).toEqual([COPY.termsUnticked]);
    expect(screen.getByRole("checkbox")).toHaveAttribute("aria-invalid", "true");
    expect(register).not.toHaveBeenCalled();
    tick();
    expect(lines()).toEqual([]);
  });

  it("typing in a field clears its line and leaves the others", () => {
    render(<MeSignUp />);
    press();
    fill({ email: "a" });
    expect(lines()).toEqual([COPY.nameEmpty, COPY.passwordEmpty, COPY.termsUnticked]);
  });

  it("an adult: sends what the API takes and nothing else, holds the address for the code, and goes to it", async () => {
    register.mockResolvedValue(undefined);
    render(<MeSignUp />);
    fill({ ...ADULT, firstName: "  Ada  ", email: " ada@example.com " });
    tick();
    press();
    await waitFor(() => expect(router.push).toHaveBeenCalledWith("/me/verify"));
    expect(register).toHaveBeenCalledWith({
      firstName: "Ada",
      email: "ada@example.com",
      password: ADULT.password,
      dateOfBirth: ADULT.dateOfBirth,
      acceptTerms: true,
    });
    expect(heldSignUp()).toEqual({ email: "ada@example.com" });
  });

  it("never sends the guardian's address with the sign-up: it is held for after the code", async () => {
    register.mockResolvedValue(undefined);
    render(<MeSignUp />);
    fill(UNDER);
    fill({ guardian: " parent@example.com " });
    tick();
    press();
    await waitFor(() => expect(router.push).toHaveBeenCalledWith("/me/verify"));
    expect(JSON.stringify(register.mock.calls)).not.toContain("parent@example.com");
    expect(heldSignUp()).toEqual({ email: ADULT.email, guardianContact: "parent@example.com" });
  });

  it("lets an under-18 sign up with the guardian's email left empty - consent gates uploading, not the account", async () => {
    register.mockResolvedValue(undefined);
    render(<MeSignUp />);
    fill(UNDER);
    tick();
    press();
    await waitFor(() => expect(router.push).toHaveBeenCalledWith("/me/verify"));
    expect(heldSignUp()).toEqual({ email: ADULT.email });
  });

  it("holds no guardian for an adult, even one typed before the date of birth changed", async () => {
    register.mockResolvedValue(undefined);
    render(<MeSignUp />);
    fill(UNDER);
    fill({ guardian: "parent@example.com", dateOfBirth: ADULT.dateOfBirth });
    tick();
    press();
    await waitFor(() => expect(router.push).toHaveBeenCalled());
    expect(heldSignUp()).toEqual({ email: ADULT.email });
  });

  it("shows the frame's working state while the account is set up, on the lockup", async () => {
    let done: () => void = () => {};
    register.mockReturnValue(new Promise<void>((r) => (done = r)));
    render(<MeSignUp />);
    fill(ADULT);
    tick();
    press();
    expect(await screen.findByRole("status")).toHaveTextContent(COPY.working);
    expect(screen.getByRole("img", { name: "Nevo" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: COPY.create })).toBeNull();
    await act(async () => done());
  });

  it("goes on to the code whatever address it was: never says an account already exists (HELD, rule 10)", async () => {
    register.mockResolvedValue(undefined);
    render(<MeSignUp />);
    fill(ADULT);
    tick();
    press();
    await waitFor(() => expect(router.push).toHaveBeenCalledWith("/me/verify"));
    expect(screen.queryByText(/already exists/i)).toBeNull();
  });

  it("a 422: the fields it names, in the lines true of them, the date of birth marked with none", async () => {
    register.mockRejectedValue(
      new ApiError(422, "x", {
        detail: {
          errors: [
            { location: ["body", "email"] },
            { location: ["body", "dateOfBirth"] },
          ],
        },
      }),
    );
    render(<MeSignUp />);
    fill(ADULT);
    tick();
    press();
    expect(await screen.findByText(COPY.emailMalformed)).toBeInTheDocument();
    expect(lines()).toEqual([COPY.emailMalformed]);
    expect(screen.getByLabelText(COPY.dateOfBirth)).toHaveAttribute("aria-invalid", "true");
    expect(screen.getByLabelText(COPY.password)).not.toHaveAttribute("aria-invalid");
    expect(router.push).not.toHaveBeenCalled();
    expect(screen.getByLabelText(COPY.firstName)).toHaveValue("Ada");
  });

  it.each([
    ["unreachable", new ApiError(0, "x")],
    ["down", new ApiError(500, "x")],
    ["sign-up switched off on the server", new ApiError(404, "Not Found")],
    ["a 422 that names nothing here", new ApiError(422, "x", { detail: { errors: [] } })],
  ])("%s: ruling 16's line, what was typed kept, Create account still there", async (_, error) => {
    register.mockRejectedValue(error);
    render(<MeSignUp />);
    fill(UNDER);
    fill({ guardian: "parent@example.com" });
    tick();
    press();
    expect(await screen.findByRole("alert")).toHaveTextContent(COPY.ours);
    expect(screen.getByLabelText(COPY.email)).toHaveValue(ADULT.email);
    expect(screen.getByLabelText(COPY.guardian)).toHaveValue("parent@example.com");
    expect(screen.getByRole("checkbox")).toBeChecked();
    expect(screen.getByRole("button", { name: COPY.create })).toBeEnabled();
    expect(heldSignUp()).toBeNull();
    expect(router.push).not.toHaveBeenCalled();
  });

  it("pressing again after a failure takes the line away while it tries", async () => {
    register.mockRejectedValueOnce(new ApiError(500, "x")).mockResolvedValueOnce(undefined);
    render(<MeSignUp />);
    fill(ADULT);
    tick();
    press();
    await screen.findByRole("alert");
    press();
    await waitFor(() => expect(router.push).toHaveBeenCalledWith("/me/verify"));
    expect(screen.queryByRole("alert")).toBeNull();
  });
});

describe("the date of birth's three lines, waiting on Lydia (item 4)", () => {
  /** Stand-ins for her lines, so a test can see where each one goes. */
  const WORDED: MeDoorLines = {
    dateOfBirthEmpty: "DOB EMPTY",
    dateOfBirthNotPast: "DOB NOT PAST",
    dateOfBirthOver120: "DOB OVER 120",
    codePaused: null,
    codeResent: null,
    confirmFirst: null,
  };
  const ALL = ["DOB EMPTY", "DOB NOT PAST", "DOB OVER 120"];
  /** The server's 422 for a date of birth, shaped as its handler shapes it (67f0a00). */
  const refused = (message: string) =>
    new ApiError(422, "x", {
      detail: {
        code: "validation_error",
        message: "Request validation failed.",
        errors: [{ type: "value_error", location: ["body", "dateOfBirth"], message }],
      },
    });
  const NOT_PAST = "Value error, must be in the past";
  const OVER_120 = "Value error, is not plausible";
  const drawn = () => ALL.filter((l) => screen.queryByText(l));

  afterEach(() => {
    door.worded = null;
  });

  it.each([NOT_PAST, OVER_120])(
    "until she words them, the server's %j marks the field and draws nothing in a line's place",
    async (message) => {
      register.mockRejectedValue(refused(message));
      render(<MeSignUp />);
      fill(ADULT);
      tick();
      press();
      const dob = await screen.findByLabelText(COPY.dateOfBirth);
      await waitFor(() => expect(dob).toHaveAttribute("aria-invalid", "true"));
      expect(dob).not.toHaveAttribute("aria-describedby");
      expect(lines()).toEqual([]);
      expect(screen.queryByRole("alert")).toBeNull();
      expect(router.push).not.toHaveBeenCalled();
    },
  );

  it("empty, once she words it: her line under the field, read with it, and nothing sent", () => {
    door.worded = WORDED;
    render(<MeSignUp />);
    fill({ firstName: ADULT.firstName, email: ADULT.email, password: ADULT.password });
    tick();
    press();
    expect(drawn()).toEqual(["DOB EMPTY"]);
    expect(screen.getByLabelText(COPY.dateOfBirth)).toHaveAccessibleDescription("DOB EMPTY");
    expect(register).not.toHaveBeenCalled();
  });

  it.each([
    [NOT_PAST, "DOB NOT PAST"],
    [OVER_120, "DOB OVER 120"],
  ])("the server's %j, once she words it: %s under the field", async (message, line) => {
    door.worded = WORDED;
    register.mockRejectedValue(refused(message));
    render(<MeSignUp />);
    fill(ADULT);
    tick();
    press();
    expect(await screen.findByText(line)).toBeInTheDocument();
    expect(drawn()).toEqual([line]);
    expect(screen.getByLabelText(COPY.dateOfBirth)).toHaveAccessibleDescription(line);
    expect(router.push).not.toHaveBeenCalled();
  });

  it("a date of birth the server refuses in any other words: marked, and none of her lines guessed at", async () => {
    door.worded = WORDED;
    register.mockRejectedValue(refused("Input should be a valid date"));
    render(<MeSignUp />);
    fill(ADULT);
    tick();
    press();
    const dob = await screen.findByLabelText(COPY.dateOfBirth);
    await waitFor(() => expect(dob).toHaveAttribute("aria-invalid", "true"));
    expect(drawn()).toEqual([]);
    expect(dob).not.toHaveAttribute("aria-describedby");
  });
});
