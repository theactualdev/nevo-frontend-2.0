import { beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { ApiError } from "@/lib/api/client";

const { push, loginPassword, signIn, logout, search, school, perms } =
  vi.hoisted(() => ({
    search: { current: "" },
    push: vi.fn(),
    loginPassword: vi.fn(),
    signIn: vi.fn(),
    logout: vi.fn(),
    school: vi.fn(),
    perms: vi.fn(),
  }));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push, replace: push, prefetch: vi.fn() }),
  useSearchParams: () => new URLSearchParams(search.current),
}));
vi.mock("@/lib/api", () => ({
  authApi: { loginPassword, logout },
  schoolApi: { get: school },
  permissionsApi: { me: perms },
}));
// The screen reads `signIn` off the auth context; mocking the hook is lighter
// than wrapping every render in a provider, and nothing here exercises it.
vi.mock("@/hooks", () => ({
  useAuth: () => ({ signIn, status: "guest", user: null, signOut: vi.fn() }),
}));

import { AdminSignIn } from "./AdminSignIn";

/**
 * What a failed sign-in TELLS an administrator.
 *
 * Until now this door mapped every 401 and 403 to "We couldn't sign you in
 * with those details. Check them and try again" - and then relabelled the
 * primary button "Try again". So a proprietor whose account had been paused,
 * typing the CORRECT password, was told to check it and handed a control that
 * would refuse them again for as long as they kept pressing it. A rate-limited
 * admin was told the same, which is the one instruction that extends a
 * lockout.
 *
 * `classifyLoginFailure` already parsed the three documented cases, was
 * already tested, and was already role-neutral. Both student doors and the
 * teacher door used it; this was the last one that did not.
 *
 * These assert on the MESSAGE and the BUTTON, because those are the defect.
 * Asserting that sign-in failed would have passed throughout.
 */

beforeEach(() => {
  search.current = "";
  push.mockReset();
  loginPassword.mockReset();
  signIn.mockReset();
  logout.mockReset();
  logout.mockResolvedValue(undefined);
  school.mockReset().mockResolvedValue({ name: "Brightgate Academy" });
  perms.mockReset().mockResolvedValue({ scopes: ["oversight"] });
});

const submit = () => {
  render(<AdminSignIn />);
  fireEvent.change(screen.getByLabelText("Email"), {
    target: { value: "head@brightgate.edu.ng" },
  });
  fireEvent.change(screen.getByLabelText("Password"), {
    target: { value: "a-password" },
  });
  fireEvent.click(screen.getByRole("button", { name: /^Sign in$/i }));
};

const fail = (status: number, code?: string) =>
  loginPassword.mockRejectedValueOnce(
    new ApiError(status, "no", code ? { detail: { code } } : {}),
  );

const primary = () =>
  screen.getByRole("button", { name: /^(Sign in|Try again)$/i });

/* tc-020 (30 Nov): a closed account leaves the door for 28d's staff screen. */
describe("a closed account", () => {
  it("is sent to 28d, never told the password was wrong", async () => {
    fail(401, "account_closed");
    submit();

    await vi.waitFor(() =>
      expect(push).toHaveBeenCalledWith("/auth/admin/session-expired?reason=account_closed"),
    );
    expect(screen.queryByText(/Check them and try again/i)).not.toBeInTheDocument();
  });

  it("is not read from a pause", async () => {
    fail(401, "account_paused");
    submit();

    await screen.findByText(/isn.t open at the moment/i);
    expect(push).not.toHaveBeenCalledWith(expect.stringContaining("account_closed"));
  });
});

describe("a paused account", () => {
  it("is not told the password was wrong", async () => {
    fail(401, "account_paused");
    submit();

    expect(await screen.findByText(/isn.t open at the moment/i)).toBeInTheDocument();
    expect(screen.queryByText(/Check them and try again/i)).not.toBeInTheDocument();
  });

  it("is not invited to retry, by the message or by the button", async () => {
    // The retry is the thing that cannot work. The button is the more
    // dangerous half: the copy can say one thing while the control says "Try
    // again" directly beneath it.
    fail(401, "account_paused");
    submit();

    await screen.findByText(/isn.t open at the moment/i);
    expect(primary()).toHaveTextContent(/^Sign in$/);
  });

  it("names a colleague first, then a route that exists for a sole proprietor", async () => {
    // "Your school admin can tell you more" is the teacher line and it is a
    // circle here - a proprietor IS the school admin. The refusal does not say
    // which kind of admin this is, so the line has to serve both.
    fail(401, "account_paused");
    submit();

    const msg = await screen.findByText(/isn.t open at the moment/i);
    expect(msg).toHaveTextContent(/Another administrator at your school/i);
    expect(
      screen.getByRole("link", { name: /support@nevolearning\.com/i }),
    ).toHaveAttribute("href", "mailto:support@nevolearning.com");
  });

  it("is reached by a 403 as well as a 401", async () => {
    // Backend enforces withdrawal with a 403 on some routes and a 401 here;
    // the old branch already treated the pair alike and that part was right.
    fail(403, "account_paused");
    submit();

    expect(await screen.findByText(/isn.t open at the moment/i)).toBeInTheDocument();
  });
});

describe("a rate-limited account", () => {
  it("is told to wait, and the button stops saying Try again", async () => {
    fail(401, "too_many_attempts");
    submit();

    expect(await screen.findByText(/too many attempts/i)).toHaveTextContent(
      /wait a few minutes/i,
    );
    expect(primary()).toHaveTextContent(/^Sign in$/);
  });
});

describe("an ordinary wrong password", () => {
  it("still says D02's line, and still offers the retry", async () => {
    // The fix must not cost the case the screen was designed around.
    fail(401);
    submit();

    expect(
      await screen.findByText(/We couldn't sign you in with those details/i),
    ).toBeInTheDocument();
    expect(primary()).toHaveTextContent(/^Try again$/);
  });

  it("covers an unrecognised code too, rather than guessing", async () => {
    fail(401, "some_future_code");
    submit();

    expect(
      await screen.findByText(/We couldn't sign you in with those details/i),
    ).toBeInTheDocument();
  });
});

describe("a failure that is ours", () => {
  it("blames neither the administrator nor their account", async () => {
    fail(500);
    submit();

    expect(
      await screen.findByText(/Nothing on your end/i),
    ).toBeInTheDocument();
    expect(screen.queryByText(/isn.t open at the moment/i)).not.toBeInTheDocument();
    expect(
      screen.queryByText(/Check them and try again/i),
    ).not.toBeInTheDocument();
  });

  it("keeps the retry, because a retry is exactly what a 500 deserves", async () => {
    fail(500);
    submit();

    await screen.findByText(/Nothing on your end/i);
    expect(primary()).toHaveTextContent(/^Try again$/);
  });
});

/**
 * THE DOOR THAT CELEBRATED BEFORE IT CHECKED.
 *
 * A teacher's credentials were accepted here: the screen showed "You're in",
 * held for the success beat, pushed to an admin route, and only then did
 * `proxy.ts` bounce them back. The guard held, so nothing leaked - but a
 * correct password produced what read as a broken login.
 *
 * These assert on what the door DOES, not on whether sign-in "failed":
 * `signIn` must not be called, `push` must not be called, and the message must
 * name where they belong. Asserting a failure state would have passed on the
 * old code too, because the old code eventually failed as well - just later,
 * somewhere else, and after saying the opposite.
 */

const accept = (role: string) =>
  loginPassword.mockResolvedValueOnce({ userId: "u1", role });

describe("a valid account at the wrong door", () => {
  it("never stores the session or navigates", async () => {
    accept("teacher");
    submit();

    await screen.findByText(/this is the school admin sign-in/i);
    expect(signIn).not.toHaveBeenCalled();
    expect(push).not.toHaveBeenCalled();
    // The success beat is the visible half of the bug.
    expect(screen.queryByText(/You.re in/i)).not.toBeInTheDocument();
  });

  it("names the door they belong at, and links it", async () => {
    accept("teacher");
    submit();

    const link = await screen.findByRole("link", { name: /sign in as a teacher/i });
    expect(link).toHaveAttribute("href", "/auth/teacher");
  });

  it("does not leave a live session behind when it refuses", async () => {
    // The login SUCCEEDED, so a session exists server-side. Refusing without
    // ending it leaves somebody told "not here" holding a session for
    // somewhere else.
    accept("student");
    submit();

    await screen.findByText(/this is the school admin sign-in/i);
    expect(logout).toHaveBeenCalled();
  });

  it("does not invite a retry that cannot work", async () => {
    accept("teacher");
    submit();

    await screen.findByText(/this is the school admin sign-in/i);
    expect(primary()).toHaveAccessibleName(/^Sign in$/i);
    expect(screen.queryByRole("button", { name: /Try again/i })).not.toBeInTheDocument();
  });

  it("lets both real admin roles through", async () => {
    // There is no plain "admin" - a proprietor comes back as `senco_admin`.
    // A door checking `role === "admin"` would refuse every real admin, which
    // is the failure mode `isAdminRole` exists to prevent.
    for (const role of ["senco_admin", "other_admin"]) {
      signIn.mockReset();
      accept(role);
      submit();

      await vi.waitFor(() => expect(signIn).toHaveBeenCalled());
      expect(signIn.mock.calls[0][0]).toMatchObject({ role });
    }
  });

  it("refuses a role no door serves, without inventing one", async () => {
    // A parent never signs in - they arrive by tokenised link - so there is
    // genuinely nowhere to send them and the copy must not pretend otherwise.
    accept("parent_guardian");
    submit();

    await screen.findByText(/can.t be used to sign in here/i);
    expect(screen.queryByRole("link", { name: /sign in as a/i })).not.toBeInTheDocument();
    expect(signIn).not.toHaveBeenCalled();
  });

  it("refuses a role this build has never heard of", async () => {
    // `session.role as UserRole` was a cast, not a check: an unrecognised role
    // went into the session and the role-mirror cookie, where proxy.ts matches
    // no branch and bounces from everywhere with no explanation anywhere.
    accept("district_inspector");
    submit();

    await screen.findByText(/can.t be used to sign in here/i);
    expect(signIn).not.toHaveBeenCalled();
    expect(push).not.toHaveBeenCalled();
  });
});

/**
 * BACKLOG 96: D02's "Taking you to Brightgate Academy's Overview." Every admin
 * was told "your Overview", which IT and finance admins never reach.
 */
describe("the line that says where they're going", () => {
  it("names the school and the Overview, as D02 draws it", async () => {
    accept("senco_admin");
    submit();

    expect(
      await screen.findByText("Taking you to Brightgate Academy's Overview."),
    ).toBeInTheDocument();
  });

  it("names the IT admin's own home, never the Overview", async () => {
    perms.mockResolvedValue({ scopes: ["it_sso"] });
    accept("other_admin");
    submit();

    expect(
      await screen.findByText("Taking you to Brightgate Academy's Systems overview."),
    ).toBeInTheDocument();
    expect(screen.queryByText(/Overview\.$/)).toBeNull();
  });

  it("says 'your' home when the school's name could not be read", async () => {
    school.mockRejectedValue(new Error("offline"));
    accept("senco_admin");
    submit();

    expect(
      await screen.findByText("Taking you to your Overview."),
    ).toBeInTheDocument();
  });

  it("names no destination when the home is not known, or a deep link wins", async () => {
    perms.mockRejectedValue(new Error("offline"));
    accept("senco_admin");
    submit();
    await screen.findByText(/You.re in/);
    await act(async () => {});

    expect(screen.queryByText(/Taking you to/)).toBeNull();
    cleanup();

    perms.mockResolvedValue({ scopes: ["oversight"] });
    search.current = `next=${encodeURIComponent("/admin/students")}`;
    accept("senco_admin");
    submit();
    await screen.findByText(/You.re in/);
    await act(async () => {});

    expect(screen.queryByText(/Taking you to/)).toBeNull();
    expect(perms).toHaveBeenCalledTimes(1);
  });
});

describe("where the door sends an admin once they're in", () => {
  const HOLD = { timeout: 4000 };

  it("returns them to the page they were headed for, query and all", async () => {
    const place = `/admin/students/s1?back=${encodeURIComponent("/admin/classes/c-1")}&backLabel=JSS%202A`;
    search.current = `next=${encodeURIComponent(place)}`;
    accept("senco_admin");
    submit();

    await vi.waitFor(() => expect(push).toHaveBeenCalledWith(place), HOLD);
  });

  it("goes to the console's own home when there was no place", async () => {
    accept("other_admin");
    submit();

    await vi.waitFor(() => expect(push).toHaveBeenCalledWith("/admin"), HOLD);
  });

  it("never follows a next off the admin console", async () => {
    for (const next of ["https://elsewhere.test/admin/", "//elsewhere.test/admin/", "/teacher/dashboard"]) {
      push.mockReset();
      search.current = `next=${encodeURIComponent(next)}`;
      accept("senco_admin");
      const { unmount } = render(<AdminSignIn />);
      fireEvent.change(screen.getByLabelText("Email"), { target: { value: "head@brightgate.edu.ng" } });
      fireEvent.change(screen.getByLabelText("Password"), { target: { value: "a-password" } });
      fireEvent.click(screen.getByRole("button", { name: /^Sign in$/i }));

      await vi.waitFor(() => expect(push).toHaveBeenCalledWith("/admin"), HOLD);
      unmount();
    }
  }, 20000);
});

/**
 * A DOOR THAT HAS GONE NEVER NAVIGATES (the hub, 8 Nov): Back while the
 * sign-in is answered. A "You're in" timer set after the door's cleanup had
 * run was never cleared, and pushed them from wherever they had gone.
 */
describe("Back while the sign-in is answered", () => {
  it("moves nobody, then or after the beat, once the door has gone", async () => {
    let land: (s: unknown) => void = () => {};
    loginPassword.mockReturnValue(
      new Promise((resolve) => {
        land = resolve;
      }),
    );
    submit();

    cleanup(); // Back: the door goes.
    await act(async () => {
      land({ accessToken: "tok", userId: "a-1", role: "senco_admin", expiresAt: "2099-01-01T00:00:00Z" });
    });
    // Past the success beat (`SUCCESS_HOLD_MS`, 1400).
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 1_600));
    });

    expect(push).not.toHaveBeenCalled();
  });
});
