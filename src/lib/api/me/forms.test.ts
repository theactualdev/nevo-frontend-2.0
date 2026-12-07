import { beforeEach, describe, expect, it, vi } from "vitest";

const post = vi.hoisted(() => vi.fn());
vi.mock("../client", () => ({ api: { post } }));

import { meFormsApi } from "./forms";

beforeEach(() => {
  post.mockReset().mockResolvedValue({ status: "accepted" });
});

describe("meFormsApi", () => {
  it("puts an address on the waitlist at e074d67's route, with only what it is given", async () => {
    await meFormsApi.joinWaitlist({ email: "ada@example.com" });
    expect(post).toHaveBeenCalledWith("/api/v1/me/waitlist", { email: "ada@example.com" });
  });

  it("carries the waitlist note when there is one", async () => {
    await meFormsApi.joinWaitlist({ email: "ada@example.com", note: "Physics" });
    expect(post).toHaveBeenCalledWith("/api/v1/me/waitlist", {
      email: "ada@example.com",
      note: "Physics",
    });
  });

  it("sends the enquiry to its own route", async () => {
    await meFormsApi.enquire({ email: "ada@example.com", who: "learner" });
    expect(post).toHaveBeenCalledWith("/api/v1/me/enquiry", {
      email: "ada@example.com",
      who: "learner",
    });
  });
});
