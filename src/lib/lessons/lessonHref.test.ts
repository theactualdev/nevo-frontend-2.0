import { describe, expect, it } from "vitest";
import { lessonHref } from "./lessonHref";

describe("lessonHref", () => {
  it("carries the assignment on the school's route", () => {
    expect(lessonHref("l-1", "as 9")).toBe("/student/lessons/l-1?assignment=as%209");
  });

  it("leaves a library lesson bare on the school's route", () => {
    expect(lessonHref("l-1")).toBe("/student/lessons/l-1");
    expect(lessonHref("l-1", null)).toBe("/student/lessons/l-1");
    expect(lessonHref("l-1", "")).toBe("/student/lessons/l-1");
  });

  it("is /me's own address on /me, bare: /me has no assignments", () => {
    expect(lessonHref("l-1", null, "me")).toBe("/me/lessons/l-1");
    expect(lessonHref("l-1", "as-9", "me")).toBe("/me/lessons/l-1");
  });
});

describe("lessonHref's id", () => {
  it("is one path segment on either route, whatever it holds", () => {
    expect(lessonHref("a/b c")).toBe("/student/lessons/a%2Fb%20c");
    expect(lessonHref("a/b c", null, "me")).toBe("/me/lessons/a%2Fb%20c");
  });
});
