import { afterEach, describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import type { MeUploadWords } from "./uploadWords";

/**
 * The entry to /me's upload: absent while the words are held, and a way in
 * in Lydia's words (M10, 8 Dec). The real slots are the default here;
 * `words.ruled` swaps in others to prove the hold.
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
import { ME_UPLOAD_WORDS } from "./uploadWords";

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
});

describe("the upload entry", () => {
  it("draws nothing while the upload's words are held", () => {
    words.ruled = HELD;
    const { container } = render(<MeUploadEntry />);

    expect(container).toBeEmptyDOMElement();
  });

  it("draws nothing while its own label is ruled but the flow behind it is not", () => {
    words.ruled = {
      ...ME_UPLOAD_WORDS,
      stages: { ...ME_UPLOAD_WORDS.stages, finding_sections: null },
    };
    const { container } = render(<MeUploadEntry />);

    expect(container).toBeEmptyDOMElement();
  });

  it("is a link to the upload, by its label, in Lydia's words", () => {
    render(<MeUploadEntry />);

    expect(screen.getByRole("link", { name: "Add a lesson" })).toHaveAttribute("href", ME_UPLOAD_HREF);
    expect(ME_UPLOAD_HREF).toBe("/me/upload");
  });
});
