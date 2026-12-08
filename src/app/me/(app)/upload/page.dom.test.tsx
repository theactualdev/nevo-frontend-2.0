import { afterEach, describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import type { MeUploadWords } from "@/components/me/library/uploadWords";

/**
 * /me/upload is not there while the upload's words are held: an address typed
 * by hand finds a 404, never a screen with nothing on it. Lydia worded it on
 * 8 Dec (M10), so the real words open it.
 */

const nav = vi.hoisted(() => ({
  notFound: vi.fn(() => {
    throw new Error("NEXT_HTTP_ERROR_FALLBACK;404");
  }),
}));
vi.mock("next/navigation", () => ({ notFound: nav.notFound }));
vi.mock("@/components/me/library/MeUpload", () => ({
  MeUpload: () => <div data-testid="upload" />,
}));
const words = vi.hoisted(() => ({ ruled: null as MeUploadWords | null }));
vi.mock("@/components/me/library/uploadWords", async (importOriginal) => {
  const real = await importOriginal<typeof import("@/components/me/library/uploadWords")>();
  return {
    ...real,
    get ME_UPLOAD_WORDS() {
      return words.ruled ?? real.ME_UPLOAD_WORDS;
    },
  };
});

import MeUploadPage, { generateMetadata } from "./page";

/** The hold: every slot null. */
const HELD: MeUploadWords = {
  entry: null,
  heading: null,
  choose: null,
  types: null,
  subject: null,
  send: null,
  preparing: null,
  stages: {},
  ready: null,
  resumed: null,
  card: null,
  couldNotPrepare: null,
  unreachable: null,
  askAgain: null,
  again: null,
};

afterEach(() => {
  words.ruled = null;
  nav.notFound.mockClear();
});

describe("/me/upload", () => {
  it("is a 404 while the upload's words are held", () => {
    words.ruled = HELD;
    // The page as the server calls it: a function, so it is called once.
    expect(() => MeUploadPage()).toThrow("404");
    expect(nav.notFound).toHaveBeenCalledTimes(1);
  });

  it("names no tab title while the heading is unworded", () => {
    words.ruled = HELD;
    expect(generateMetadata()).toEqual({});
  });

  it("draws the upload in Lydia's words", () => {
    render(<MeUploadPage />);

    expect(nav.notFound).not.toHaveBeenCalled();
    expect(screen.getByTestId("upload")).toBeInTheDocument();
  });

  it("takes its tab title from the heading: Lydia's 'Add a lesson'", () => {
    expect(generateMetadata()).toEqual({ title: "Add a lesson - Nevo" });
  });
});
