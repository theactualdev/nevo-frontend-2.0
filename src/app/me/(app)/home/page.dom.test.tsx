import { afterEach, describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import type { ReactNode } from "react";
import type { MeUploadWords } from "@/components/me/library/uploadWords";

/**
 * /me's Home route draws the school's Home, which reads its route itself, with
 * the upload entry in its `lead` slot. Home is stubbed to draw only that slot.
 */

vi.mock("@/components/student/Home/HomeDashboard", () => ({
  HomeDashboard: ({ lead }: { lead?: ReactNode }) => <div data-testid="home">{lead}</div>,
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

import MeHomePage, { metadata } from "./page";

afterEach(() => {
  words.ruled = null;
});

describe("/me's Home route", () => {
  it("draws Home under the tab's title", () => {
    render(<MeHomePage />);

    expect(screen.getByTestId("home")).toBeTruthy();
    expect(metadata.title).toBe("Home - Nevo");
  });

  it("puts nothing above the lessons while the upload's words are held", () => {
    render(<MeHomePage />);

    expect(screen.getByTestId("home")).toBeEmptyDOMElement();
  });

  it("puts the upload entry above the lessons once they are ruled", () => {
    words.ruled = {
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
    render(<MeHomePage />);

    expect(screen.getByRole("link", { name: "ENTRY" })).toHaveAttribute("href", "/me/upload");
  });
});
