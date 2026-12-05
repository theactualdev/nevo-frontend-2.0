import { existsSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { NextRequest } from "next/server";
import { config, proxy } from "./proxy";
import { ACCOUNT_COOKIE, ROLE_COOKIE } from "@/lib/auth/session";
import { USER_ROLES } from "@/lib/constants/permissions";

/**
 * THE DOOR A BASELINE REACHED THE WRONG CHILD'S ACCOUNT THROUGH.
 *
 * `/student/onboarding` was on the pre-auth allowance, which is correct for the
 * flow and was wrong for its first screen: a child with a live session could
 * walk the whole of onboarding again - name, school, class, then the motor
 * baseline - and the measurements were taken from whoever was holding the
 * tablet while the session belonged to whoever was still signed in.
 *
 * The guard had no tests of its own, so these cover the student branch rather
 * than only the new line. Every case here is a route somebody can type.
 */

const request = (path: string, role?: string, account?: string) => {
  const url = new URL(path, "https://app.nevo.test");
  const req = new NextRequest(url);
  if (role) req.cookies.set(ROLE_COOKIE, role);
  if (account) req.cookies.set(ACCOUNT_COOKIE, account);
  return req;
};

/** Where the guard sent this request, or null when it let it through. */
const destination = (
  path: string,
  role?: string,
  account?: string,
): string | null => {
  const res = proxy(request(path, role, account));
  const location = res.headers.get("location");
  return location ? new URL(location).pathname : null;
};

const CHILD = USER_ROLES.STUDENT;

describe("a signed-in child at the onboarding door", () => {
  it("is sent home rather than asked to make a second account", () => {
    expect(destination("/student/onboarding", CHILD)).toBe("/student/dashboard");
  });

  it("is sent home when the path carries a trailing slash", () => {
    // Without normalising, this falls through to the pre-auth allowance and
    // renders the exact screen the case above closes.
    expect(destination("/student/onboarding/", CHILD)).toBe("/student/dashboard");
  });

  it("is sent home even with a ?token=, which no longer brings anyone", () => {
    // The allowance was for a join link, a different child arriving on a
    // device someone was signed into. A child is never sent a link (design,
    // D5), so a token on this address is nobody's.
    expect(destination("/student/onboarding?token=abc123", CHILD)).toBe(
      "/student/dashboard",
    );
  });

  it("is let through on every step after the first", () => {
    // Onboarding ends by storing the session before routing on, so these are
    // legitimately reached WITH one. Bouncing them breaks the end of the flow
    // for every new child.
    for (const step of ["school", "sequence", "teacher-join"]) {
      expect(
        destination(`/student/onboarding/${step}`, CHILD),
        step,
      ).toBeNull();
    }
  });
});

describe("what the guard already promised, now held down", () => {
  it("lets a child with no session onboard", () => {
    // Guarding this would make the product unusable for every new student.
    expect(destination("/student/onboarding")).toBeNull();
    expect(destination("/student/onboarding/school")).toBeNull();
    expect(destination("/student/onboarding/teacher-join")).toBeNull();
  });

  it("sends a signed-out visitor to the child's door, not a password form", () => {
    expect(destination("/student/dashboard")).toBe("/auth/login");
  });

  it("remembers where they were headed", () => {
    const res = proxy(request("/student/lesson/l-1"));
    const url = new URL(res.headers.get("location")!);
    expect(url.searchParams.get("next")).toBe("/student/lesson/l-1");
  });

  it("does not accept a teacher's cookie as a child's", () => {
    // The mirror carries a role and this branch must read it, not merely
    // check that some session exists.
    expect(destination("/student/dashboard", USER_ROLES.TEACHER)).toBe("/auth/login");
  });

  it("bounces a signed-in child off both of their own doors", () => {
    expect(destination("/auth/login", CHILD)).toBe("/student/dashboard");
    expect(destination("/auth/sign-in", CHILD)).toBe("/student/dashboard");
  });

  it("leaves those doors open to a child who is not signed in", () => {
    expect(destination("/auth/login")).toBeNull();
    expect(destination("/auth/sign-in")).toBeNull();
  });
});

/**
 * THE RETIRED DOORS ARE GONE, not merely unlinked (SCRUM-208).
 *
 * Steps 1 and 3 - name and age, class - were deleted on 30 Sep, and the entry
 * link never resolved for anyone (B2). A page left behind would still render
 * for anyone who typed its address, so the pages themselves are gone and the
 * guard no longer waves the entry link through.
 */
describe("the onboarding routes SCRUM-208 retired", () => {
  const page = (route: string) =>
    existsSync(new URL(`./app/${route}/page.tsx`, import.meta.url));

  it("have no page, so they 404", () => {
    expect(page("student/onboarding/name")).toBe(false);
    expect(page("student/onboarding/class")).toBe(false);
    expect(page("student/entry/[token]")).toBe(false);
  });

  it("guard the old entry link like any other student route", () => {
    expect(destination("/student/entry/tok-abc123")).toBe("/auth/login");
    expect(destination("/student/entryway")).toBe("/auth/login");
  });

  it("leave the two doors into 05 Entry in place", () => {
    // Guards the test above: if the paths were wrong, every page would look
    // absent and the first case would pass against nothing.
    expect(page("student/onboarding/school")).toBe(true);
    expect(page("student/onboarding/teacher-join")).toBe(true);
    expect(page("student/onboarding/sequence")).toBe(true);
  });
});

/**
 * THE TEACHER BRANCH, which had no test of its own (audit T246). Every case
 * is a route somebody can type.
 */
describe("the teacher console's guard", () => {
  const TEACHER = USER_ROLES.TEACHER;

  it("lets a teacher in", () => {
    expect(destination("/teacher/dashboard", TEACHER)).toBeNull();
    expect(destination("/teacher/classes/c-1", TEACHER)).toBeNull();
  });

  it("sends anyone else to the teacher door, remembering where they were headed", () => {
    const res = proxy(request("/teacher/classes/c-1"));
    const to = new URL(res.headers.get("location")!);

    expect(to.pathname).toBe("/auth/teacher");
    expect(to.searchParams.get("next")).toBe("/teacher/classes/c-1");
  });

  it("remembers the query too, where a tab or a section lives (T217)", () => {
    const res = proxy(request("/teacher/lessons/l-1/review?section=3"));
    const to = new URL(res.headers.get("location")!);

    expect(to.searchParams.get("next")).toBe("/teacher/lessons/l-1/review?section=3");
  });

  it("does not take a child's or an admin's cookie as a teacher's", () => {
    expect(destination("/teacher/dashboard", USER_ROLES.STUDENT)).toBe("/auth/teacher");
    // There is no plain "admin": these are the two the backend sends.
    expect(destination("/teacher/dashboard", USER_ROLES.SENCO_ADMIN)).toBe("/auth/teacher");
    expect(destination("/teacher/dashboard", USER_ROLES.OTHER_ADMIN)).toBe("/auth/teacher");
    expect(destination("/teacher/dashboard", USER_ROLES.PARENT_GUARDIAN)).toBe("/auth/teacher");
  });

  it("leaves help open to a teacher who cannot sign in", () => {
    // Its endpoint is public for the same reason: the person who needs the
    // support details most is the one locked out.
    expect(destination("/teacher/help")).toBeNull();
  });

  it("leaves onboarding open, since it is how a teacher gets a session", () => {
    expect(destination("/teacher/onboarding")).toBeNull();
  });
});

/**
 * The admin door read `?next=` all along. The guard handed it the path and
 * dropped the query, where a list's filters and the way back (`?back=`) live.
 */
describe("the admin console's guard", () => {
  it("sends anyone else to the admin door, remembering where they were headed", () => {
    const to = new URL(proxy(request("/admin/classes/c-1")).headers.get("location")!);

    expect(to.pathname).toBe("/auth/admin");
    expect(to.searchParams.get("next")).toBe("/admin/classes/c-1");
  });

  it("remembers the query too", () => {
    const path = `/admin/students/s1?back=${encodeURIComponent("/admin/classes/c-1")}&backLabel=JSS%202A`;
    const to = new URL(proxy(request(path, USER_ROLES.TEACHER)).headers.get("location")!);

    expect(to.pathname).toBe("/auth/admin");
    expect(to.searchParams.get("next")).toBe(path);
  });

  it("lets both admin roles in", () => {
    expect(destination("/admin/students", USER_ROLES.SENCO_ADMIN)).toBeNull();
    expect(destination("/admin/students", USER_ROLES.OTHER_ADMIN)).toBeNull();
  });
});

/**
 * /me (3 Dec): Nevo for one person. Its learner's role is "student", the same
 * as a school child's, so the guard reads the account mirror beside the role
 * (`ACCOUNT_COOKIE`, from `GET /auth/me`). Every case is a route somebody can
 * type, or a link the backend sends.
 */
describe("the /me guard", () => {
  const INDIVIDUAL = "individual";
  const learner = (path: string) => destination(path, CHILD, INDIVIDUAL);
  const DOORS = ["/me", "/me/signup", "/me/verify", "/me/sign-in", "/me/forgot-password"];

  it("leaves its five doors open to anyone signed out", () => {
    for (const path of DOORS) expect(destination(path)).toBeNull();
  });

  it("sends a signed-in learner home from them", () => {
    for (const path of DOORS) expect(learner(path)).toBe("/me/home");
  });

  it("treats a trailing slash as the same door", () => {
    expect(destination("/me/sign-in/")).toBeNull();
    expect(learner("/me/sign-in/")).toBe("/me/home");
    expect(learner("/me/")).toBe("/me/home");
  });

  it("leaves its doors open to a school account, whose sign-in there the wrong-door screen answers (D128)", () => {
    expect(destination("/me/sign-in", CHILD)).toBeNull();
    expect(destination("/me/sign-in", CHILD, "school")).toBeNull();
    expect(destination("/me/sign-in", USER_ROLES.TEACHER)).toBeNull();
  });

  it("lets a signed-in learner into the app", () => {
    expect(learner("/me/home")).toBeNull();
    expect(learner("/me/lessons/l-1")).toBeNull();
    expect(learner("/me/onboarding")).toBeNull();
    expect(learner("/me/waiting")).toBeNull();
  });

  it("sends anyone else to the /me door, remembering where they were headed, query and all", () => {
    // The Paystack return page: the reference lives in the query.
    const path = "/me/billing/complete?reference=ref-1&trxref=ref-1";
    const to = new URL(proxy(request(path)).headers.get("location")!);

    expect(to.pathname).toBe("/me/sign-in");
    expect(to.searchParams.get("next")).toBe(path);
  });

  it("does not take a school account's cookies as a learner's", () => {
    expect(destination("/me/home", CHILD)).toBe("/me/sign-in");
    expect(destination("/me/home", CHILD, "school")).toBe("/me/sign-in");
    expect(destination("/me/home", USER_ROLES.TEACHER)).toBe("/me/sign-in");
    expect(destination("/me/home", USER_ROLES.TEACHER, INDIVIDUAL)).toBe("/me/sign-in");
  });

  it("does not take an account cookie with no role beside it", () => {
    expect(destination("/me/home", undefined, INDIVIDUAL)).toBe("/me/sign-in");
  });

  it("opens no door on a prefix of a door's name", () => {
    expect(destination("/me/signups")).toBe("/me/sign-in");
    expect(destination("/me/sign-in/extra")).toBe("/me/sign-in");
  });

  it("does not guard a route that only begins with the same letters", () => {
    expect(destination("/media/kit")).toBeNull();
  });

  it("runs on /me", () => {
    expect(config.matcher).toEqual(expect.arrayContaining(["/me", "/me/:path*"]));
  });
});

describe("a /me learner at the school's doors", () => {
  it("is sent to /me, never into the school app", () => {
    expect(destination("/student/dashboard", CHILD, "individual")).toBe("/me/home");
    expect(destination("/student/lesson/l-1", CHILD, "individual")).toBe("/me/home");
    expect(destination("/student/onboarding", CHILD, "individual")).toBe("/me/home");
    expect(destination("/student/onboarding/school", CHILD, "individual")).toBe("/me/home");
  });

  it("is sent to /me from the child's sign-in doors", () => {
    expect(destination("/auth/login", CHILD, "individual")).toBe("/me/home");
    expect(destination("/auth/sign-in", CHILD, "individual")).toBe("/me/home");
  });

  it("leaves a school child where the school sends them", () => {
    expect(destination("/student/dashboard", CHILD, "school")).toBeNull();
    expect(destination("/auth/login", CHILD, "school")).toBe("/student/dashboard");
    expect(destination("/student/onboarding", CHILD, "school")).toBe("/student/dashboard");
  });
});
