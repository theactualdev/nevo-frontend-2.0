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

/**
 * S75, L112 (f): the harder item the engine chose, asked for only when its
 * adapt reply says `stepUp`. The path and body are the spec's own
 * (`learning_product_step_up`, e820f78); the reply goes back as given.
 */
describe("asking for the step-up", () => {
  const SESSION = "4f1c2a9e-8b7d-4c3a-9e2f-1a2b3c4d5e6f";
  const SEGMENT = "0b9d6c1e-2f3a-4b5c-8d7e-6f5a4b3c2d1e";

  it("posts the part to the sitting's step-up route and returns the reply", async () => {
    const reply = { sessionId: SESSION, available: false };
    post.mockResolvedValueOnce(reply);

    await expect(lessonsApi.stepUp(LESSON, SESSION, SEGMENT)).resolves.toBe(reply);
    expect(post).toHaveBeenCalledExactlyOnceWith(
      `/api/v1/lessons/${LESSON}/sessions/${SESSION}/step-up`,
      { segmentId: SEGMENT },
    );
  });
});
