import { describe, expect, it } from "vitest";
import { meNext } from "./meNext";

describe("where /me's sign-in may send someone afterwards", () => {
  it("keeps a /me page, with its query", () => {
    expect(meNext("/me/tiers")).toBe("/me/tiers");
    expect(meNext("/me")).toBe("/me");
    expect(meNext("/me/lessons/abc?part=2")).toBe("/me/lessons/abc?part=2");
    expect(meNext(["/me/home", "/elsewhere"])).toBe("/me/home");
  });

  it("drops anything that is not a /me page, however it is dressed", () => {
    for (const raw of [
      undefined,
      "",
      "/student/home",
      "/meet",
      "/me/../student",
      "/me/%2e%2e/admin",
      "//evil.test/me",
      "/\\evil.test",
      "https://evil.test/me",
      "me/home",
    ]) {
      expect(meNext(raw)).toBeUndefined();
    }
  });
});
