import { describe, expect, it } from "vitest";
import { meLessonIdOf, meReturnPathOf, meServerPath, meWayBack } from "./doors";

/**
 * WHERE /ME'S ONBOARDING GOES BACK TO: the school's `returnPathOf`,
 * `lessonIdOf` and `wayBack` (`lib/auth/onboardingGate`), with /me's pages.
 * The way back arrives in a URL anyone can write, so only a same-site /me page
 * is taken, and never one that would undo what onboarding just finished.
 */

const LESSON = "0b6d3a4e-8f7c-4c1a-9d2e-5f6a7b8c9d0e";

describe("meReturnPathOf", () => {
  it.each(["/me/home", "/me/lessons", `/me/lessons/${LESSON}`, "/me/progress?tab=all"])(
    "takes %s, a /me page",
    (path) => {
      expect(meReturnPathOf(path)).toBe(path);
    },
  );

  it.each([
    ["onboarding, which would send them round again", "/me/onboarding"],
    ["a step inside onboarding", "/me/onboarding/motor"],
    ["the sign-in door", "/me/sign-in"],
    ["the sign-up door", "/me/signup"],
    ["the code door", "/me/verify"],
    ["the forgot-password door", "/me/forgot-password"],
    ["welcome", "/me"],
    ["a school page", "/student/dashboard"],
    ["another site", "https://example.com/me/home"],
    ["a protocol-relative address", "//example.com/me/home"],
    ["a doubled slash", "/me//home"],
    ["dots", "/me/../student/dashboard"],
    ["nothing at all", undefined],
    ["a list", ["/me/home"]],
  ])("refuses %s", (_why, value) => {
    expect(meReturnPathOf(value)).toBeNull();
  });
});

describe("meLessonIdOf", () => {
  it("reads the lesson from the /me player's address", () => {
    expect(meLessonIdOf(`/me/lessons/${LESSON}`)).toBe(LESSON);
  });

  it.each(["/me/lessons", `/me/lessons/${LESSON}/summary`, "/me/lessons/not-a-uuid", `/student/lessons/${LESSON}`])(
    "reads none from %s",
    (path) => {
      expect(meLessonIdOf(path)).toBeNull();
    },
  );
});

describe("meServerPath", () => {
  it("puts the lesson the server names in the school's words into /me's", () => {
    expect(meServerPath(`/student/lessons/${LESSON}`)).toBe(`/me/lessons/${LESSON}`);
  });

  it.each(["/student/dashboard", "/student/onboarding", `https://nevolearning.com/student/lessons/${LESSON}`, null, 7])(
    "makes nothing of %s",
    (named) => {
      expect(meServerPath(named)).toBeNull();
    },
  );
});

describe("meWayBack", () => {
  it("prefers the server's lesson, in /me's words", () => {
    expect(meWayBack([`/student/lessons/${LESSON}`], "/me/home")).toBe(`/me/lessons/${LESSON}`);
  });

  it("falls back to the page the refusal brought", () => {
    expect(meWayBack([null, undefined], "/me/progress")).toBe("/me/progress");
  });

  it("is nothing when neither names a /me page", () => {
    expect(meWayBack(["/student/dashboard"], "/me/sign-in")).toBeNull();
  });
});
