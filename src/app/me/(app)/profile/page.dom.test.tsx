import { describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import MeProfilePage, { metadata } from "./page";

/** /me's Profile route draws the school's Profile, which reads its route itself. */

vi.mock("@/components/student/Profile/ProfileSettings", () => ({
  ProfileSettings: () => <div data-testid="profile" />,
}));

describe("/me's Profile route", () => {
  it("draws Profile under the tab's title", () => {
    render(<MeProfilePage />);

    expect(screen.getByTestId("profile")).toBeTruthy();
    expect(metadata.title).toBe("Profile & Settings - Nevo");
  });
});
