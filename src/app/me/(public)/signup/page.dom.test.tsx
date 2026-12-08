import { afterEach, describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";

/**
 * /me/signup is not there until sign-up opens (`ME_SIGN_UP_OPEN`). Registration
 * is on at the server, so a page anyone could type would open sign-up before
 * Lydia's words are in; an address typed by hand finds a 404 instead.
 */

const nav = vi.hoisted(() => ({
  notFound: vi.fn(() => {
    throw new Error("NEXT_HTTP_ERROR_FALLBACK;404");
  }),
}));
vi.mock("next/navigation", () => ({ notFound: nav.notFound }));
vi.mock("@/components/me/account/MeSignUp", () => ({
  MeSignUp: () => <div data-testid="sign-up" />,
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

import MeSignUpPage, { generateMetadata } from "./page";

afterEach(() => {
  door.open = false;
  nav.notFound.mockClear();
});

describe("/me/signup", () => {
  it("is a 404 while sign-up is shut, with no title of its own", () => {
    // The page as the server calls it: a function, so it is called once.
    expect(() => MeSignUpPage()).toThrow("404");
    expect(nav.notFound).toHaveBeenCalledTimes(1);
    expect(generateMetadata()).toEqual({});
  });

  it("is frame 50 once sign-up opens, titled by its heading", () => {
    door.open = true;
    render(<MeSignUpPage />);
    expect(screen.getByTestId("sign-up")).toBeInTheDocument();
    expect(nav.notFound).not.toHaveBeenCalled();
    expect(generateMetadata()).toEqual({ title: "Create your account - Nevo" });
  });
});
