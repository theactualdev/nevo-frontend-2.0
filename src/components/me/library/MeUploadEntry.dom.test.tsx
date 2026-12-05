import { afterEach, describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import type { MeUploadWords } from "./uploadWords";

/**
 * The entry to /me's upload: absent while the words are held, and a way in
 * once they are. The real slots are the default here; `words.ruled` swaps in
 * test words to prove the absence is the hold's and not a broken component.
 */

const words = vi.hoisted(() => ({ ruled: null as MeUploadWords | null }));
vi.mock("./uploadWords", async (importOriginal) => {
  const real = await importOriginal<typeof import("./uploadWords")>();
  return {
    ...real,
    get ME_UPLOAD_WORDS() {
      return words.ruled ?? real.ME_UPLOAD_WORDS;
    },
  };
});

import { ME_UPLOAD_HREF, MeUploadEntry } from "./MeUploadEntry";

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
});

describe("the upload entry", () => {
  it("draws nothing while the upload's words are held", () => {
    const { container } = render(<MeUploadEntry />);

    expect(container).toBeEmptyDOMElement();
  });

  it("draws nothing while its own label is ruled but the flow behind it is not", () => {
    words.ruled = { ...RULED, open: null };
    const { container } = render(<MeUploadEntry />);

    expect(container).toBeEmptyDOMElement();
  });

  it("is a link to the upload, by its label, once the words are ruled", () => {
    words.ruled = RULED;
    render(<MeUploadEntry />);

    expect(screen.getByRole("link", { name: "ENTRY" })).toHaveAttribute("href", ME_UPLOAD_HREF);
    expect(ME_UPLOAD_HREF).toBe("/me/upload");
  });
});
