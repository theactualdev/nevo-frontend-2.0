import { describe, expect, it } from "vitest";
import { isMePage, meOnboardingDoor, meOnboardingPath, meSessionEndedDoor } from "./doors";

/*
 * THE CLIENT'S DOORS ON /me. A /me session only ever renders /me pages (the
 * route guard keeps it there), so the page a refusal lands on says whose
 * session it was, even after the session has been cleared. Every door here
 * is a /me one: a school door would be bounced to /me/home by the guard, and
 * the learner would lose where they were.
 */

describe("isMePage", () => {
  it("knows /me and everything under it", () => {
    expect(isMePage("/me")).toBe(true);
    expect(isMePage("/me/")).toBe(true);
    expect(isMePage("/me/lessons/l-1")).toBe(true);
    expect(isMePage("/me?from=x")).toBe(true);
  });

  it("does not take a route that only begins with the same letters", () => {
    expect(isMePage("/media")).toBe(false);
    expect(isMePage("/student/me")).toBe(false);
    expect(isMePage(null)).toBe(false);
    expect(isMePage(undefined)).toBe(false);
  });
});

describe("meSessionEndedDoor", () => {
  it("sends the learner to the /me door, with where they were", () => {
    expect(meSessionEndedDoor(null, "/me/lessons/l-1")).toBe(
      "/me/sign-in?next=%2Fme%2Flessons%2Fl-1",
    );
  });

  it("carries the backend's reason, encoded", () => {
    expect(meSessionEndedDoor("session_replaced", "/me/home")).toBe(
      "/me/sign-in?reason=session_replaced&next=%2Fme%2Fhome",
    );
    expect(meSessionEndedDoor("a code&x=1", "/me/home")).toBe(
      "/me/sign-in?reason=a%20code%26x%3D1&next=%2Fme%2Fhome",
    );
  });

  it("takes no way back to a door, nor to anywhere off /me", () => {
    expect(meSessionEndedDoor(null, "/me/sign-in")).toBe("/me/sign-in");
    expect(meSessionEndedDoor(null, "/me")).toBe("/me/sign-in");
    expect(meSessionEndedDoor(null, "/student/progress")).toBe("/me/sign-in");
    expect(meSessionEndedDoor(null, null)).toBe("/me/sign-in");
  });
});

describe("meOnboardingDoor", () => {
  const refused = { detail: { code: "onboarding_required" } };

  it("sends a learner refused for onboarding to /me's, and back afterwards", () => {
    expect(meOnboardingDoor(409, refused, "/me/lessons/l-1", "?segment=2")).toBe(
      "/me/onboarding?next=%2Fme%2Flessons%2Fl-1%3Fsegment%3D2",
    );
  });

  it("does nothing for any other refusal", () => {
    expect(meOnboardingDoor(409, { detail: { code: "lesson_preparation_failed" } }, "/me/lessons/l-1")).toBeNull();
    expect(meOnboardingDoor(403, refused, "/me/lessons/l-1")).toBeNull();
  });

  it("does nothing while the learner is already in onboarding", () => {
    expect(meOnboardingDoor(409, refused, "/me/onboarding")).toBeNull();
    expect(meOnboardingDoor(409, refused, "/me/onboarding/motor")).toBeNull();
  });
});

describe("meOnboardingPath", () => {
  it("is /me's onboarding, with the page to come back to once it is finished", () => {
    expect(meOnboardingPath("/me/lessons", "?tab=all")).toBe(
      "/me/onboarding?next=%2Fme%2Flessons%3Ftab%3Dall",
    );
  });

  it("takes no way back to a door", () => {
    expect(meOnboardingPath("/me")).toBe("/me/onboarding");
    expect(meOnboardingPath("/me/sign-in")).toBe("/me/onboarding");
  });
});
