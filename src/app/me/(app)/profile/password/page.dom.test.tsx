import { describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import MeChangePasswordPage, { metadata } from "./page";
import { mePhoneTop, meProfileBack, meHasBottomNav } from "@/components/me/app/meNav";

/**
 * /me's Change password, under Profile: the shell draws Profile's rail and, on
 * a phone, the Back control alone, which leads up to Profile, as the Change
 * Password frame does.
 */

vi.mock("@/components/me/account/MeChangePassword", () => ({
  MeChangePassword: () => <div data-testid="change-password" />,
}));

describe("/me's Change password route", () => {
  it("draws the screen under the tab's title", () => {
    render(<MeChangePasswordPage />);

    expect(screen.getByTestId("change-password")).toBeTruthy();
    expect(metadata.title).toBe("Change password - Nevo");
  });

  it("keeps Profile's shell: Back alone on a phone, up to Profile, and no bottom nav", () => {
    expect(mePhoneTop("/me/profile/password")).toBe("back");
    expect(meProfileBack("/me/profile/password", "/me/home")).toBe("/me/profile");
    expect(meHasBottomNav("/me/profile/password")).toBe(false);
  });
});
