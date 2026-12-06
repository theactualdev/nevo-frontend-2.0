import { describe, expect, it } from "vitest";
import { learnerHrefs } from "./learnerHrefs";

describe("learnerHrefs", () => {
  it("is the school's addresses by default", () => {
    const to = learnerHrefs();
    expect(to.lessons).toBe("/student/lessons");
    expect(to.home).toBe("/student/dashboard");
    expect(to.ending("l-1", "summary")).toBe("/student/lessons/l-1/summary");
    expect(to.ending("l-1", "review")).toBe("/student/lessons/l-1/review");
  });

  it("is /me's own addresses on /me", () => {
    const to = learnerHrefs("me");
    expect(to.lessons).toBe("/me/lessons");
    expect(to.home).toBe("/me/home");
    expect(to.ending("l-1", "summary")).toBe("/me/lessons/l-1/summary");
    expect(to.ending("a/b", "review")).toBe("/me/lessons/a%2Fb/review");
  });
});
