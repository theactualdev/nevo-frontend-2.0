import { afterEach, describe, expect, it, vi } from "vitest";
import { meAccountApi } from "./account";
import { meFetch } from "@/lib/mocks/me";

afterEach(() => vi.unstubAllGlobals());

describe("whoAmI", () => {
  it("asks the server who the stored session's account is, and gives back its answer", async () => {
    const account = {
      userId: "learner-1",
      accountType: "individual",
      role: "student",
      emailVerified: true,
      firstName: "Ada",
      consent: { required: true, state: "outstanding" },
    };
    const stub = meFetch({ "GET /api/v1/auth/me": account });
    vi.stubGlobal("fetch", stub.fetch);

    await expect(meAccountApi.whoAmI()).resolves.toEqual(account);
    expect(stub.calls).toEqual(["GET /api/v1/auth/me"]);
  });
});
