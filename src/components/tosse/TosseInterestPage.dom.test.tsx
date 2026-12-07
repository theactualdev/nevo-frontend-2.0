import { afterEach, describe, expect, it } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { TosseInterestPage } from "./TosseInterestPage";

/**
 * The page's small text against TOSSE Frame's 6 Dec contrast pass: near-black
 * at 0.68 on cream wherever it was 0.3 or 0.4, and the tagline and the chosen
 * role's mark in Violet-Ink where they were Soft Violet. jsdom reads inline
 * colours back in its own form: rgba with spaces, and hex as rgb.
 */

const FLOOR = "rgba(43, 43, 47, 0.68)";
const VIOLET_INK = "rgb(91, 94, 143)";

afterEach(cleanup);

describe("TOSSE's small text at the 6 Dec contrast floor", () => {
  it("draws the typed fields' placeholders and the role's at 0.68", () => {
    render(<TosseInterestPage />);

    const css = [...document.querySelectorAll("style")]
      .map((s) => s.textContent)
      .join("\n");
    expect(css).toMatch(
      /\.tosse-in::placeholder\s*\{\s*color:\s*rgba\(43,\s*43,\s*47,\s*0\.68\)/,
    );
    expect(screen.getByText("Select your role").style.color).toBe(FLOOR);
  });

  it("draws the country code and the confidentiality line at 0.68", () => {
    render(<TosseInterestPage />);

    expect(screen.getByLabelText("Country code").style.color).toBe(FLOOR);
    expect(
      screen.getByText(/Your information is kept confidential/).style.color,
    ).toBe(FLOOR);
  });

  it("draws the tagline and the chosen role's mark in Violet-Ink", () => {
    render(<TosseInterestPage />);

    expect(screen.getByText("Learning, made fluid.").style.color).toBe(VIOLET_INK);

    fireEvent.click(screen.getByRole("combobox"));
    fireEvent.click(screen.getAllByRole("option")[0]);
    fireEvent.click(screen.getByRole("combobox"));
    const mark = screen
      .getByRole("option", { selected: true })
      .querySelector<HTMLElement>('[aria-hidden="true"]')!;
    expect(mark.style.color).toBe(VIOLET_INK);
  });

  it("draws the role's chevron at navy 0.79, as the frame does", () => {
    render(<TosseInterestPage />);

    const chevron = screen
      .getByRole("combobox")
      .querySelector<HTMLElement>('[aria-hidden="true"]')!;
    expect(chevron.style.color).toBe("rgba(59, 63, 110, 0.79)");
  });
});
