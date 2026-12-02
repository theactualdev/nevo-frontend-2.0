import { optionNames } from "@/test/nevoSelect";
import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { visibleText } from "@/test/visibleText";
import { ApiError } from "@/lib/api/client";
import type { AdminStudentRow } from "@/lib/api/students";
import { IepExporterView } from "./IepExporterView";

/**
 * A failed roster read turned this screen into a dead end.
 *
 * `.catch(() => setStudents([]))` left the picker with nothing to choose, so
 * `studentId` stayed "" and "Generate draft" was disabled forever, with nothing
 * anywhere on the screen saying why. A SENCo sitting down to draft an IEP
 * before a parents' meeting simply could not proceed and was told nothing.
 *
 * The GUARDIAN read in this same file got exactly this fix in #269. This is its
 * sibling, three lines above it, and it was missed.
 */

const list = vi.fn();
const create = vi.fn();
vi.mock("@/lib/api/export", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/api/export")>();
  return { ...actual, exportApi: { ...actual.exportApi, create: (b: unknown) => create(b) } };
});

vi.mock("@/lib/api/students", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/api/students")>();
  return {
    ...actual,
    studentsApi: {
      ...actual.studentsApi,
      list: () => list(),
      parentLinks: async () => [],
    },
  };
});

const student = (i: number): AdminStudentRow => ({
  id: `s${i}`,
  name: `Amara Okafor ${i}`,
  loginIdentifier: `amara${i}`,
  status: "active",
  ageBand: "11-14",
  consent: { status: "not_sent", actorId: null, actorName: null, timestamp: null, channel: null },
});

describe("IepExporterView student picker", () => {
  it("says the roster read failed instead of offering an empty picker", async () => {
    list.mockRejectedValue(new Error("500"));

    const { container } = render(<IepExporterView />);

    await waitFor(() =>
      expect(visibleText(container)).toMatch(/couldn't read your student list/i),
    );
    // The wording that separates a broken GET from a school with no learners.
    expect(visibleText(container)).toMatch(/not a record that it's empty/i);
    // And the disabled button is explained rather than just inert.
    expect(visibleText(container)).toMatch(
      /nobody to choose from until that list loads/i,
    );
    expect(screen.getByRole("button", { name: "Generate draft" })).toBeDisabled();
  });

  it("offers a retry that actually re-reads", async () => {
    list.mockRejectedValueOnce(new Error("500"));
    list.mockResolvedValueOnce([student(1), student(2)]);

    const { container } = render(<IepExporterView />);
    const retry = await screen.findByRole("button", { name: "Try again" });
    retry.click();

    const picker = screen.getByRole("combobox", { name: "Student" });
    await waitFor(() => expect(optionNames(picker)).toContain("Amara Okafor 1"));
    expect(visibleText(container)).not.toMatch(/couldn't read your student list/i);
  });

  it("says nothing about a failure when the roster reads fine", async () => {
    list.mockResolvedValue([student(1)]);

    const { container } = render(<IepExporterView />);
    const picker = screen.getByRole("combobox", { name: "Student" });
    await waitFor(() => expect(optionNames(picker)).toContain("Amara Okafor 1"));
    expect(visibleText(container)).not.toMatch(/couldn't read/i);
    expect(visibleText(container)).not.toMatch(/nobody to choose from/i);
  });
});

describe("opening the exporter on a child", () => {
  it("preselects the child the learner profile sent", async () => {
    list.mockResolvedValue([student(1), student(2)]);
    render(<IepExporterView initialStudentId="s2" />);
    const picker = await screen.findByRole("combobox", { name: "Student" });
    await waitFor(() => expect(picker).toHaveTextContent("Amara Okafor 2"));
  });

  it("starts empty when the id is not on this school's roster", async () => {
    list.mockResolvedValue([student(1)]);
    render(<IepExporterView initialStudentId="someone-else" />);
    const picker = await screen.findByRole("combobox", { name: "Student" });
    await waitFor(() => expect(optionNames(picker)).toEqual(["Amara Okafor 1"]));
    expect(picker).toHaveTextContent("Choose a student");
    // The harm the picker cannot show: a draft for a child not on the roster.
    await new Promise((r) => setTimeout(r, 10));
    expect(screen.getByRole("button", { name: "Generate draft" })).toBeDisabled();
  });
});

describe("a refusal in the IEP exporter", () => {
  it("says it is about access instead of offering to read again", async () => {
    list.mockRejectedValue(new ApiError(403, "forbidden"));
    const { container } = render(<IepExporterView />);
    await waitFor(() => expect(visibleText(container)).toMatch(/don't have access to the IEP exporter/));
    expect(visibleText(container)).not.toMatch(/couldn't read your student list/i);
  });
});

  it("says a refused draft is about access, not something to try again", async () => {
    list.mockResolvedValue([student(1)]);
    create.mockRejectedValue(new ApiError(403, "forbidden"));
    const { container } = render(<IepExporterView initialStudentId="s1" />);
    await waitFor(() => expect(screen.getByRole("button", { name: "Generate draft" })).toBeInTheDocument());
    fireEvent.change(container.querySelector("#iep-from")!, { target: { value: "2026-09-01" } });
    fireEvent.change(container.querySelector("#iep-to")!, { target: { value: "2026-09-30" } });
    fireEvent.click(screen.getByRole("button", { name: "Generate draft" }));
    await waitFor(() => expect(visibleText(container)).toMatch(/don't have access to the IEP exporter/));
    expect(visibleText(container)).not.toMatch(/give it another try/);
  });

  const draftFails = async (err: ApiError) => {
    list.mockResolvedValue([student(1)]);
    create.mockRejectedValue(err);
    const view = render(<IepExporterView initialStudentId="s1" />);
    await waitFor(() => expect(screen.getByRole("button", { name: "Generate draft" })).toBeInTheDocument());
    fireEvent.change(view.container.querySelector("#iep-from")!, { target: { value: "2026-09-01" } });
    fireEvent.change(view.container.querySelector("#iep-to")!, { target: { value: "2026-09-30" } });
    fireEvent.click(screen.getByRole("button", { name: "Generate draft" }));
    return view;
  };

  // S18: an outage says the server's own sentence, which says try again later.
  it("says the server's sentence when drafting is down for now", async () => {
    const { container } = await draftFails(
      new ApiError(503, "down", {
        detail: {
          code: "safety_check_unavailable",
          message: "Nevo cannot complete its safety check right now. Please try again later.",
        },
      }),
    );
    await waitFor(() =>
      expect(visibleText(container)).toMatch(/Nevo cannot complete its safety check right now\. Please try again later\./),
    );
    expect(visibleText(container)).not.toMatch(/don't have access/);
  });

  // S18: a draft the safety review held is a 403 that is NOT about access, and
  // the lesson wording the route sends with it is untrue of a draft Nevo wrote.
  it("never calls a held draft a refusal of access, nor says the lesson wording", async () => {
    const { container } = await draftFails(
      new ApiError(403, "held", {
        detail: {
          code: "content_safety_blocked",
          message: "This lesson content did not pass the safety review. Please review the wording and try again.",
        },
      }),
    );
    await waitFor(() => expect(visibleText(container)).toMatch(/Nothing has been shared/));
    expect(visibleText(container)).not.toMatch(/don't have access/);
    expect(visibleText(container)).not.toMatch(/lesson content|review the wording/i);
  });

/*
 * Rule 1 (Hub, 1 Dec; L125): D08's line said "how {first} learns best", the
 * learning-styles claim Lydia took off the child on 17 Oct. It is gone.
 */
describe("what the draft is said to cover", () => {
  it("never says how the child learns best", async () => {
    list.mockResolvedValue([student(1)]);
    const { container } = render(<IepExporterView />);

    await waitFor(() =>
      expect(visibleText(container)).toMatch(
        /The draft covers engagement, pacing and working memory, and areas of growth\. It never includes scores\./,
      ),
    );
    expect(visibleText(container)).not.toMatch(/learns? best/i);
  });
});
