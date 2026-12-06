import { afterEach, describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import type { MeUploadWords } from "@/components/me/library/uploadWords";

/**
 * /me/upload is not there until the upload's words are ruled: an address typed
 * by hand finds a 404, never a screen with nothing on it.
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

const RULED: MeUploadWords = {
  entry: "ENTRY",
  heading: null,
  choose: "CHOOSE",
  types: null,
  subject: null,
  send: "SEND",
  preparing: "PREPARING",
  stages: {},
  ready: null,
  open: "OPEN",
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
    // The page as the server calls it: a function, so it is called once.
    expect(() => MeUploadPage()).toThrow("404");
    expect(nav.notFound).toHaveBeenCalledTimes(1);
  });

  it("names no tab title while the heading is unworded", () => {
    expect(generateMetadata()).toEqual({});
  });

  it("draws the upload once the words are ruled", () => {
    words.ruled = RULED;
    render(<MeUploadPage />);

    expect(nav.notFound).not.toHaveBeenCalled();
    expect(screen.getByTestId("upload")).toBeInTheDocument();
  });

  it("takes its tab title from the heading once it is worded", () => {
    words.ruled = { ...RULED, heading: "HEADING" };

    expect(generateMetadata()).toEqual({ title: "HEADING - Nevo" });
  });
});
