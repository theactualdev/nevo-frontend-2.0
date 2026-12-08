import { afterEach, describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";

/**
 * /me/verify opens with sign-up, on the same switch (`ME_SIGN_UP_OPEN`): it is
 * the second half of signing up, and its own lines wait on Lydia too. Until
 * then an address typed by hand finds a 404.
 */

const nav = vi.hoisted(() => ({
  notFound: vi.fn(() => {
    throw new Error("NEXT_HTTP_ERROR_FALLBACK;404");
  }),
}));
vi.mock("next/navigation", () => ({ notFound: nav.notFound }));
vi.mock("@/components/me/account/MeVerify", () => ({
  MeVerify: () => <div data-testid="code" />,
}));
const door = vi.hoisted(() => ({ open: false }));
vi.mock("@/lib/api/me/doors", async (importOriginal) => {
  const real = await importOriginal<typeof import("@/lib/api/me/doors")>();
  return {
    ...real,
    get ME_SIGN_UP_OPEN() {
      return door.open;
    },
  };
});

import MeVerifyPage, { generateMetadata } from "./page";

afterEach(() => {
  door.open = false;
  nav.notFound.mockClear();
});

describe("/me/verify", () => {
  it("is a 404 while sign-up is shut, with no title of its own", () => {
    // The page as the server calls it: a function, so it is called once.
    expect(() => MeVerifyPage()).toThrow("404");
    expect(nav.notFound).toHaveBeenCalledTimes(1);
    expect(generateMetadata()).toEqual({});
  });

  it("is frame 51 once sign-up opens, titled by its heading", () => {
    door.open = true;
    render(<MeVerifyPage />);
    expect(screen.getByTestId("code")).toBeInTheDocument();
    expect(nav.notFound).not.toHaveBeenCalled();
    expect(generateMetadata()).toEqual({ title: "Check your email - Nevo" });
  });
});
