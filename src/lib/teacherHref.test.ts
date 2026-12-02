import { readdirSync, statSync } from "node:fs";
import { join, relative, sep } from "node:path";
import { describe, expect, it } from "vitest";
import { TEACHER_PAGES, teacherHref } from "./teacherHref";

/**
 * CHECK 33: a teacher's notification is a link only to a teacher screen this
 * console has and the viewer can open.
 */

describe("a route this console does not have", () => {
  it("is not a link - the modality-shift digest's target at b9142de", () => {
    expect(teacherHref("/teacher/adaptation-insights", true)).toBeUndefined();
  });

  it("is not a link when it is another console's, or another site's", () => {
    expect(teacherHref("/admin/learning-support", true)).toBeUndefined();
    expect(teacherHref("/student/lesson/l-1", true)).toBeUndefined();
    expect(teacherHref("https://example.com/teacher", true)).toBeUndefined();
    expect(teacherHref("//example.com/teacher", true)).toBeUndefined();
    expect(teacherHref("/teachers", true)).toBeUndefined();
  });

  it("is not a link when an id is not one", () => {
    expect(teacherHref("/teacher/students/../../admin", true)).toBeUndefined();
    expect(teacherHref("/teacher/classes/..", true)).toBeUndefined();
    expect(teacherHref("/teacher/students/a%2F..", true)).toBeUndefined();
  });

  it("is not a link when there is no target", () => {
    expect(teacherHref(null, true)).toBeUndefined();
    expect(teacherHref(undefined, true)).toBeUndefined();
    expect(teacherHref("", true)).toBeUndefined();
  });
});

describe("a route this console has", () => {
  it("is a link, with its query and hash as sent", () => {
    expect(teacherHref("/teacher/connect?thread=th-1", false)).toBe("/teacher/connect?thread=th-1");
    expect(teacherHref("/teacher/students/s-1/clear-pin?class=c-1", false)).toBe(
      "/teacher/students/s-1/clear-pin?class=c-1",
    );
    expect(teacherHref("/teacher/lessons/0b9e-41/review#key-points", false)).toBe(
      "/teacher/lessons/0b9e-41/review#key-points",
    );
    expect(teacherHref("/teacher/classes/", false)).toBe("/teacher/classes/");
    expect(teacherHref("/teacher", false)).toBe("/teacher");
  });
});

describe("Learning Support", () => {
  it("is a link for a holder of the role", () => {
    expect(teacherHref("/teacher/learning-support", true)).toBe("/teacher/learning-support");
    expect(teacherHref("/teacher/learning-support?student=s-1", true)).toBe(
      "/teacher/learning-support?student=s-1",
    );
  });

  it("is not a link for a teacher who does not hold it - the attention digest sends it to every teacher", () => {
    expect(teacherHref("/teacher/learning-support", false)).toBeUndefined();
    expect(teacherHref("/teacher/learning-support/", false)).toBeUndefined();
  });
});

describe("the table", () => {
  it("is every page the teacher console has, and only those", () => {
    const root = join(process.cwd(), "src/app/teacher");
    const pages = (dir: string): string[] =>
      readdirSync(dir).flatMap((name) => {
        const p = join(dir, name);
        if (statSync(p).isDirectory()) return pages(p);
        return name === "page.tsx" ? [p] : [];
      });
    const routes = pages(root).map((p) => {
      const rel = relative(root, p).split(sep).slice(0, -1).join("/");
      return rel ? `/teacher/${rel}` : "/teacher";
    });

    expect([...TEACHER_PAGES].sort()).toEqual(routes.sort());
  });
});
