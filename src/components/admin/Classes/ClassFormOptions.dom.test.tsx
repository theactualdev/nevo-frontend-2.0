import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, waitFor } from "@testing-library/react";
import { ClassFormSheet } from "./ClassFormSheet";

/**
 * R10 (S5, live at backend b9142de, 1 Dec): D05 draws Section and Academic
 * session as selects, and `GET /classes/options` now gives their choices. The
 * session starts on the school's default (Lydia 25 Nov, L75: the server holds
 * it and an admin edits it). Unread, or a failed read, leaves them typed -
 * never a list made up here.
 */

const options = vi.fn();
vi.mock("@/lib/api/classes", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/api/classes")>();
  return {
    ...actual,
    classesApi: { ...actual.classesApi, list: async () => [], options: () => options() },
  };
});
vi.mock("@/lib/api/subjects", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/api/subjects")>();
  return { ...actual, subjectsApi: { ...actual.subjectsApi, list: async () => [] } };
});

beforeEach(() => {
  options.mockReset();
});

describe("the class form's pickers (R10, L75)", () => {
  it("offers the server's sections and sessions as selects, the session on the school's default", async () => {
    options.mockResolvedValue({
      sections: ["A", "B", "C"],
      academicSessions: ["2025/2026", "2026/2027"],
      defaultAcademicSession: "2026/2027",
    });
    const { baseElement } = render(<ClassFormSheet onClose={vi.fn()} onSaved={vi.fn()} />);
    await waitFor(() => expect(baseElement.querySelector("#class-session")?.tagName).not.toBe("INPUT"));
    expect(baseElement.querySelector("#class-session")?.textContent).toMatch(/2026\/2027/);
    expect(baseElement.querySelector("#class-section")?.tagName).not.toBe("INPUT");
    expect(baseElement.querySelector("#class-section")?.textContent).toMatch(/Choose a section/);
  });

  it("keeps the fields typed when the options can't be read", async () => {
    options.mockRejectedValue(new Error("down"));
    const { baseElement } = render(<ClassFormSheet onClose={vi.fn()} onSaved={vi.fn()} />);
    await waitFor(() => expect(options).toHaveBeenCalled());
    await new Promise((r) => setTimeout(r, 0));
    expect(baseElement.querySelector("#class-session")?.tagName).toBe("INPUT");
    expect((baseElement.querySelector("#class-session") as HTMLInputElement).value).toBe("");
    expect(baseElement.querySelector("#class-section")?.tagName).toBe("INPUT");
  });

  it("asks nothing of the server when editing, where these fields aren't offered", async () => {
    render(
      <ClassFormSheet
        existing={{ id: "c-1", name: "JSS 1A", yearGroup: "JSS1", section: null, academicSession: null, capacity: null } as never}
        onClose={vi.fn()}
        onSaved={vi.fn()}
      />,
    );
    await new Promise((r) => setTimeout(r, 0));
    expect(options).not.toHaveBeenCalled();
  });
});
