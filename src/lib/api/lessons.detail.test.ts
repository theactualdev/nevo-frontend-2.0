import { beforeEach, describe, expect, it, vi } from "vitest";

const { get } = vi.hoisted(() => ({ get: vi.fn() }));
vi.mock("./client", () => ({ api: { get, post: vi.fn(), put: vi.fn(), patch: vi.fn(), del: vi.fn() } }));

import { lessonsApi } from "./lessons";

/**
 * Where a lesson is read from. The school's child reads the content route;
 * a /me learner reads the shared lesson route, which `account_scope` lets
 * both kinds of account read and which answers the same schema.
 */

const LESSON = "3f0c8b1e-9a4d-4c2b-8e7f-1a2b3c4d5e6f";

beforeEach(() => {
  get.mockReset().mockResolvedValue({});
});

describe("reading a lesson", () => {
  it("is the content route on the school's side, by default", async () => {
    await lessonsApi.detail(LESSON);
    await lessonsApi.detail(LESSON, "school");

    for (const [path] of get.mock.calls) {
      expect(path).toBe(`/api/content/lessons/${LESSON}`);
    }
  });

  it("is the shared lesson route on /me", async () => {
    await lessonsApi.detail(LESSON, "me");

    expect(get).toHaveBeenCalledExactlyOnceWith(`/api/v1/lessons/${LESSON}`);
  });
});
