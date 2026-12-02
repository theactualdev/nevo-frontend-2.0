import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { SchoolSettings } from "./SchoolSettings";

/**
 * L75 (Lydia, 25 Nov; S19 live at backend b9142de): "The server holds a
 * default and the admin edits it, with the field required so nobody ships an
 * unedited default." The academic session new classes take, in Settings'
 * Academic year section: the school's own, or the default Nevo works out
 * (`GET /classes/options`), YYYY/YYYY with consecutive years, saved with the
 * section.
 */

const get = vi.fn();
const saveAcademic = vi.fn();
vi.mock("@/lib/api/school", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/api/school")>();
  return {
    ...actual,
    schoolApi: {
      ...actual.schoolApi,
      get: () => get(),
      saveAcademic: (p: unknown) => saveAcademic(p),
    },
  };
});
const options = vi.fn();
vi.mock("@/lib/api/classes", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/api/classes")>();
  return { ...actual, classesApi: { ...actual.classesApi, options: () => options() } };
});

const school = (academicConfig: Record<string, unknown> = {}) => ({
  id: "sch1",
  name: "Brightgate Academy",
  code: "BRG-1",
  retentionPolicy: "contract",
  retentionDays: 365,
  profile: {},
  academicConfig,
});

const section = () => document.getElementById("settings-academic-year") as HTMLElement;
const field = async () => (await screen.findByLabelText("Academic session")) as HTMLInputElement;
const save = () => within(section()).getByRole("button", { name: "Save changes" });

beforeEach(() => {
  vi.clearAllMocks();
  options.mockResolvedValue({ sections: [], academicSessions: [], defaultAcademicSession: "2026/2027" });
  saveAcademic.mockImplementation(async (p: Record<string, unknown>) => school(p));
});

describe("the academic session new classes take (L75)", () => {
  it("shows Nevo's default while the school has set none", async () => {
    get.mockResolvedValue(school());
    render(<SchoolSettings />);
    await waitFor(async () => expect((await field()).value).toBe("2026/2027"));
  });

  it("shows the school's own session over the default", async () => {
    get.mockResolvedValue(school({ currentAcademicSession: "2025/2026" }));
    render(<SchoolSettings />);
    expect((await field()).value).toBe("2025/2026");
  });

  it("saves an edited session with the section", async () => {
    get.mockResolvedValue(school({ currentAcademicSession: "2025/2026" }));
    render(<SchoolSettings />);
    fireEvent.change(await field(), { target: { value: "2026/2027" } });
    fireEvent.click(save());
    await waitFor(() =>
      expect(saveAcademic).toHaveBeenCalledWith(
        expect.objectContaining({ currentAcademicSession: "2026/2027" }),
      ),
    );
  });

  it("won't save it empty, or as years that aren't consecutive or YYYY/YYYY", async () => {
    get.mockResolvedValue(school({ currentAcademicSession: "2025/2026" }));
    render(<SchoolSettings />);
    const input = await field();
    for (const bad of ["", "2026/2028", "2026-2027", "26/27"]) {
      fireEvent.change(input, { target: { value: bad } });
      expect(save()).toBeDisabled();
      expect(input).toHaveAttribute("aria-invalid", "true");
    }
    fireEvent.change(input, { target: { value: "2027/2028" } });
    expect(save()).not.toBeDisabled();
    expect(input).not.toHaveAttribute("aria-invalid");
  });

  it("with no session known and no default read, blocks nothing and sends none", async () => {
    options.mockRejectedValue(new Error("down"));
    get.mockResolvedValue(school({ yearStart: "2026-09-01", yearEnd: "2027-07-20" }));
    render(<SchoolSettings />);
    expect((await field()).value).toBe("");
    fireEvent.change(screen.getByLabelText("Year starts"), { target: { value: "2026-09-08" } });
    expect(save()).not.toBeDisabled();
    fireEvent.click(save());
    await waitFor(() => expect(saveAcademic).toHaveBeenCalled());
    expect(saveAcademic.mock.calls[0][0]).not.toHaveProperty("currentAcademicSession");
  });
});
