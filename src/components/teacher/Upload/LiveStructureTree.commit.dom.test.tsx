import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";

const { confirm, push } = vi.hoisted(() => ({ confirm: vi.fn(), push: vi.fn() }));
vi.mock("@/lib/api/uploads", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/api/uploads")>();
  return { ...actual, uploadsApi: { ...actual.uploadsApi, confirm } };
});
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push, replace: push, prefetch: vi.fn() }),
}));

import { LiveStructureTree } from "./LiveStructureTree";
import { SystemMessagesProvider } from "@/components/shared/SystemMessages";

/**
 * C07d draws "Added to your library." once a unit goes in. The commit landed
 * on the Library with no word, which the assign wizard had already fixed for
 * the same complaint. Rendered inside the real bar, so the line is the one a
 * teacher reads.
 */

const STRUCTURE = {
  lessonId: "l-1",
  modules: [],
  lessons: [
    { lessonId: "l-1", title: "Rivers", sequenceOrder: 1, modules: [] },
    { lessonId: "l-2", title: "Deltas", sequenceOrder: 2, modules: [] },
  ],
};

beforeEach(() => {
  confirm.mockReset().mockResolvedValue({});
  push.mockReset();
});

const commit = () => {
  render(
    <SystemMessagesProvider>
      <LiveStructureTree uploadId="u-1" structure={STRUCTURE as never} blockName="Water" />
    </SystemMessagesProvider>,
  );
  fireEvent.click(screen.getByRole("button", { name: /Looks right - add to my library/ }));
  fireEvent.click(screen.getByRole("button", { name: "Yes, add them" }));
};

describe("adding a unit to the library", () => {
  it("says it was added in place, with C07d's second line, and Done goes to the library", async () => {
    commit();

    expect(await screen.findByText("Added to your library.")).toBeInTheDocument();
    expect(screen.getByText("You can still edit any lesson later.")).toBeInTheDocument();
    // In place, as C07d draws it: nothing navigates until Done.
    expect(push).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole("button", { name: "Done" }));
    expect(push).toHaveBeenCalledWith("/teacher/lessons");
  });

  it("says C07d's calm line while the unit goes in", async () => {
    let land: (v: unknown) => void = () => {};
    confirm.mockReturnValue(new Promise((r) => (land = r)));
    commit();

    expect(await screen.findByText("Adding to your library…")).toBeInTheDocument();
    land({});
    expect(await screen.findByText("Added to your library.")).toBeInTheDocument();
  });

  it("says nothing of the kind when the commit failed", async () => {
    confirm.mockRejectedValue(new Error("network"));
    commit();

    expect(await screen.findByText(/couldn.t add that to your library/)).toBeInTheDocument();
    expect(screen.queryByText("Added to your library.")).not.toBeInTheDocument();
    expect(push).not.toHaveBeenCalled();
  });
});

/**
 * tl-c07f-01 (audit 30 Nov): a unit read as one lesson says so, in C07f's
 * words, on the live tree.
 */
describe("a unit the parser read as one lesson", () => {
  const ONE = {
    lessonId: "l-1",
    modules: [],
    lessons: [{ lessonId: "l-1", title: "Rivers", sequenceOrder: 1, modules: [] }],
  };

  it("says it looks like one continuous lesson, and that it can still be split", () => {
    render(
      <SystemMessagesProvider>
        <LiveStructureTree uploadId="u-1" structure={ONE as never} blockName="Water" />
      </SystemMessagesProvider>,
    );

    expect(screen.getByText("This looks like one continuous lesson.")).toBeInTheDocument();
    expect(
      screen.getByText(/You can still split it into more lessons if you.d like\./),
    ).toBeInTheDocument();
  });

  it("says nothing of the kind for a unit of several lessons", () => {
    render(
      <SystemMessagesProvider>
        <LiveStructureTree uploadId="u-1" structure={STRUCTURE as never} blockName="Water" />
      </SystemMessagesProvider>,
    );

    expect(screen.queryByText("This looks like one continuous lesson.")).toBeNull();
  });
});
