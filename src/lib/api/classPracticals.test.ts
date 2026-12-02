import { describe, expect, it, vi } from "vitest";

/**
 * S63 part 1: the class practicals read is wired, not drawn - the C26 mark,
 * link and list are built together once L121 is answered (Hub, 2 Dec).
 */

const { get } = vi.hoisted(() => ({ get: vi.fn() }));
vi.mock("./client", async (importOriginal) => {
  const actual = await importOriginal<typeof import("./client")>();
  return { ...actual, api: { ...actual.api, get: (path: string) => get(path) } };
});

import { classesApi } from "./classes";

describe("classesApi.practicals", () => {
  it("reads one class's practicals from S63's route", async () => {
    get.mockResolvedValue({ classId: "c-1", practicals: [] });

    expect(await classesApi.practicals("c-1")).toEqual({ classId: "c-1", practicals: [] });
    expect(get).toHaveBeenCalledWith("/api/v1/classes/c-1/practicals");
  });
});
