import { describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import MeHomePage, { metadata } from "./page";

/** /me's Home route draws the school's Home, which reads its route itself. */

vi.mock("@/components/student/Home/HomeDashboard", () => ({
  HomeDashboard: () => <div data-testid="home" />,
}));

describe("/me's Home route", () => {
  it("draws Home under the tab's title", () => {
    render(<MeHomePage />);

    expect(screen.getByTestId("home")).toBeTruthy();
    expect(metadata.title).toBe("Home - Nevo");
  });
});
