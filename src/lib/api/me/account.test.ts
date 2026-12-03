import { beforeEach, describe, expect, it, vi } from "vitest";

const api = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn() }));
vi.mock("@/lib/api/client", () => ({ api }));

import { meAccountApi, resendGuardianInvite } from "./account";

/**
 * /me's account calls, against the live contract (e074d67). The guardian's
 * address never rides on sign-up: the app holds it until the code is in.
 */

beforeEach(() => {
  api.get.mockReset().mockResolvedValue({});
  api.post.mockReset().mockResolvedValue({});
});

describe("signing up", () => {
  it("sends the registration and nothing else, and resolves to nothing", async () => {
    api.post.mockResolvedValue({ status: "accepted" });
    const body = {
      firstName: "Ada",
      email: "ada@example.com",
      password: "a long password",
      dateOfBirth: "2010-04-02",
      acceptTerms: true as const,
    };
    await expect(meAccountApi.register(body)).resolves.toBeUndefined();
    expect(api.post).toHaveBeenCalledWith("/api/v1/auth/register", body);
    expect(Object.keys(api.post.mock.calls[0][1])).not.toContain("guardianContact");
  });
});

describe("the emailed code", () => {
  it("checks the code and hands back the session without storing it", async () => {
    api.post.mockResolvedValue({ accessToken: "t", userId: "u" });
    await expect(meAccountApi.verifyEmail({ email: "ada@example.com", code: "123456" })).resolves.toEqual({
      accessToken: "t",
      userId: "u",
    });
    expect(api.post).toHaveBeenCalledWith("/api/v1/auth/verify-email", {
      email: "ada@example.com",
      code: "123456",
    });
  });

  it("asks for a fresh code by address", async () => {
    await expect(meAccountApi.resendCode("ada@example.com")).resolves.toBeUndefined();
    expect(api.post).toHaveBeenCalledWith("/api/v1/auth/verify-email/resend", { email: "ada@example.com" });
  });
});

describe("who is signed in, and the guardian wait", () => {
  it("reads the account kind and the consent", async () => {
    await meAccountApi.whoAmI();
    await meAccountApi.consent();
    expect(api.get).toHaveBeenNthCalledWith(1, "/api/v1/auth/me");
    expect(api.get).toHaveBeenNthCalledWith(2, "/api/v1/me/consent");
  });

  it("names a guardian by email only", async () => {
    await meAccountApi.inviteGuardian("parent@example.com");
    expect(api.post).toHaveBeenCalledWith("/api/v1/me/guardian-invite", { contact: "parent@example.com" });
  });

  it("sends the link again, the same call wherever it is pressed", async () => {
    await resendGuardianInvite();
    await meAccountApi.resendGuardianInvite();
    expect(api.post).toHaveBeenCalledTimes(2);
    expect(api.post.mock.calls.every(([path, body]) => path === "/api/v1/me/guardian-invite/resend" && body === undefined)).toBe(true);
  });
});
