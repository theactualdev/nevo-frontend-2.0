import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * `allOpen` reads every concern nobody has marked as seen (14 Oct:
 * `openOnly`, `limit`, `offset`), and says whether it got to the end - the
 * Learning Support screen counts them and may say "none are waiting" only
 * on a complete read.
 */

const { get } = vi.hoisted(() => ({ get: vi.fn() }));
vi.mock("./client", async (importOriginal) => {
  const actual = await importOriginal<typeof import("./client")>();
  return { ...actual, api: { ...actual.api, get: (path: string, opts: unknown) => get(path, opts) } };
});

import { escalationsApi, type Escalation } from "./escalations";

const row = (id: string): Escalation => ({
  id,
  studentId: "s1",
  studentFirstName: "Ada",
  teacherId: "t1",
  note: "…",
  recentPicture: "",
  generatedAt: "2026-10-14T09:00:00Z",
  acknowledged: false,
});
const page = (n: number, from = 0) => Array.from({ length: n }, (_, i) => row(`e${from + i}`));

beforeEach(() => {
  get.mockReset();
});

/*
 * S27: the list says in a header whether it was narrowed for this viewer. The
 * read reports the server's word, and null where none came.
 */
describe("escalationsApi.allOpen, and X-Narrowed", () => {
  const answer = (header: string | null) => (_path: string, opts: { onResponse?: (r: Response) => void }) => {
    opts.onResponse?.(new Response("[]", { headers: header === null ? {} : { "X-Narrowed": header } }));
    return Promise.resolve(page(3));
  };

  it("says the list was narrowed when the server says so", async () => {
    get.mockImplementation(answer("true"));
    expect((await escalationsApi.allOpen()).narrowed).toBe(true);
  });

  it("says it was not, when the server says not", async () => {
    get.mockImplementation(answer("false"));
    expect((await escalationsApi.allOpen()).narrowed).toBe(false);
  });

  it("says nothing where no header came", async () => {
    get.mockImplementation(answer(null));
    expect((await escalationsApi.allOpen()).narrowed).toBeNull();
  });
});

describe("escalationsApi.allOpen", () => {
  it("asks for open ones only, and stops at a short page", async () => {
    get.mockResolvedValueOnce(page(100)).mockResolvedValueOnce(page(3, 100));
    const { open, complete } = await escalationsApi.allOpen();
    expect(open).toHaveLength(103);
    expect(complete).toBe(true);
    expect(get).toHaveBeenNthCalledWith(1, "/api/v1/escalations", expect.objectContaining({
      params: { openOnly: true, limit: 100, offset: 0 },
    }));
    expect(get).toHaveBeenNthCalledWith(2, "/api/v1/escalations", expect.objectContaining({
      params: { openOnly: true, limit: 100, offset: 100 },
    }));
  });

  it("is complete on an empty first page", async () => {
    get.mockResolvedValueOnce([]);
    expect(await escalationsApi.allOpen()).toEqual({ open: [], complete: true, narrowed: null });
  });

  it("says it isn't complete when the pages run out on a full one", async () => {
    get.mockResolvedValue(page(100));
    const { open, complete } = await escalationsApi.allOpen(2);
    expect(open).toHaveLength(200);
    expect(complete).toBe(false);
  });

  it("passes the server's own filter through", async () => {
    get.mockResolvedValueOnce([]);
    await escalationsApi.allOpen(10, { classId: "c-1" });
    expect(get).toHaveBeenCalledWith("/api/v1/escalations", expect.objectContaining({
      params: { classId: "c-1", openOnly: true, limit: 100, offset: 0 },
    }));
  });
});

/**
 * `all` is the Learning Support list's read: seen concerns INCLUDED (Lydia,
 * copy pass, 7 Nov: "acknowledged concerns stay on the list").
 */
describe("escalationsApi.all", () => {
  it("asks for every concern, seen ones too, and stops at a short page", async () => {
    get.mockResolvedValueOnce(page(100)).mockResolvedValueOnce(page(1, 100));
    const { concerns, complete } = await escalationsApi.all();
    expect(concerns).toHaveLength(101);
    expect(complete).toBe(true);
    expect(get).toHaveBeenNthCalledWith(1, "/api/v1/escalations", expect.objectContaining({
      params: { limit: 100, offset: 0 },
    }));
    expect(get).toHaveBeenNthCalledWith(2, "/api/v1/escalations", expect.objectContaining({
      params: { limit: 100, offset: 100 },
    }));
  });

  it("says it isn't complete when the pages run out on a full one", async () => {
    get.mockResolvedValue(page(100));
    const { concerns, complete } = await escalationsApi.all(2);
    expect(concerns).toHaveLength(200);
    expect(complete).toBe(false);
  });
});
