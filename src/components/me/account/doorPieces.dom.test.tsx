import { afterEach, describe, expect, it } from "vitest";
import { render, screen } from "@testing-library/react";
import { clearHeldSignUp, heldSignUp, holdSignUp } from "./heldSignUp";
import { MeDoorFrame, MeDoorWorking } from "./MeDoorFrame";
import { MeField } from "./MeField";

/**
 * The pieces every /me door shares: the frame, the field, the working ring,
 * and what sign-up holds for the code screen.
 */

afterEach(() => window.sessionStorage.clear());

describe("the door frame", () => {
  it("puts the wordmark in the corner and the door in the main region", () => {
    render(
      <MeDoorFrame>
        <h1>A door</h1>
      </MeDoorFrame>,
    );
    expect(screen.getByRole("banner")).toBeInTheDocument();
    expect(screen.getByRole("main")).toContainElement(screen.getByRole("heading", { name: "A door" }));
  });

  it("starts at the top on a phone only when asked", () => {
    const { rerender } = render(<MeDoorFrame>x</MeDoorFrame>);
    expect(screen.getByRole("main").className).toContain("items-center");
    expect(screen.getByRole("main").className).not.toContain("items-start");
    rerender(<MeDoorFrame top>x</MeDoorFrame>);
    expect(screen.getByRole("main").className).toContain("items-start");
  });

  it("the working state is a status with its line", () => {
    render(<MeDoorWorking line="Setting up your account" />);
    expect(screen.getByRole("status")).toHaveTextContent("Setting up your account");
  });
});

describe("the door field", () => {
  it("is named by its label and marks an error without a word", () => {
    const { container, rerender } = render(<MeField label="Email" value="" onChange={() => {}} />);
    const before = container.textContent;
    expect(screen.getByLabelText("Email")).not.toHaveAttribute("aria-invalid");
    rerender(<MeField label="Email" value="" onChange={() => {}} invalid />);
    expect(screen.getByLabelText("Email")).toHaveAttribute("aria-invalid", "true");
    expect(container.textContent).toBe(before);
  });
});

describe("what sign-up holds", () => {
  it("keeps the address, and the guardian's only when there is one", () => {
    holdSignUp({ email: "ada@example.com" });
    expect(heldSignUp()).toEqual({ email: "ada@example.com" });
    holdSignUp({ email: "ada@example.com", guardianContact: "parent@example.com" });
    expect(heldSignUp()).toEqual({ email: "ada@example.com", guardianContact: "parent@example.com" });
  });

  it("is gone once cleared, and reads nothing from a damaged entry", () => {
    holdSignUp({ email: "ada@example.com" });
    clearHeldSignUp();
    expect(heldSignUp()).toBeNull();
    window.sessionStorage.setItem("nevo.me.signUp", "{not json");
    expect(heldSignUp()).toBeNull();
    window.sessionStorage.setItem("nevo.me.signUp", JSON.stringify({ guardianContact: "x" }));
    expect(heldSignUp()).toBeNull();
  });
});
