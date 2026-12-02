import { beforeEach, describe, expect, it, vi } from "vitest";

const { post } = vi.hoisted(() => ({ post: vi.fn() }));
vi.mock("./client", () => ({ api: { get: vi.fn(), post, put: vi.fn(), patch: vi.fn(), del: vi.fn() } }));

import { lessonsApi } from "./lessons";

/**
 * Opening a sitting, and S48's "Start this lesson again". `startAgain` is a
 * query parameter of `POST /api/v1/lessons/{lesson_id}/session`, so it goes
 * as the client's params and the path stays the spec's own - a path with the
 * query written into it reads to the contract gate as one the spec lacks.
 */

const LESSON = "3f0c8b1e-9a4d-4c2b-8e7f-1a2b3c4d5e6f";

beforeEach(() => {
  post.mockReset().mockResolvedValue({});
});

describe("opening a sitting", () => {
  it("posts to the spec's path, asking to start again only where asked", async () => {
    await lessonsApi.startSession(LESSON, { startAgain: true });

    expect(post).toHaveBeenCalledExactlyOnceWith(`/api/v1/lessons/${LESSON}/session`, {}, {
      params: { startAgain: true },
    });
  });

  it("sends no startAgain on an ordinary opening", async () => {
    await lessonsApi.startSession(LESSON);
    await lessonsApi.startSession(LESSON, { startAgain: false });

    for (const [path, , options] of post.mock.calls) {
      expect(path).toBe(`/api/v1/lessons/${LESSON}/session`);
      expect(options).toEqual({ params: { startAgain: undefined } });
    }
  });
});
