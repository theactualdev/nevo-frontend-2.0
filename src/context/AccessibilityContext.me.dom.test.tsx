import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, render, screen } from "@testing-library/react";
import { AccessibilityProvider, useAccessibility } from "./AccessibilityContext";
import { clearSession, setSession, type AccountType } from "@/lib/auth/session";

const { personalGet, personalUpdate } = vi.hoisted(() => ({
  personalGet: vi.fn(),
  personalUpdate: vi.fn(),
}));
vi.mock("@/lib/api/settings", () => ({
  personalSettingsApi: { get: personalGet, update: personalUpdate },
}));

/**
 * A /ME LEARNER'S SETTINGS STAY ON THE DEVICE.
 *
 * The provider sits at the root, above every route, and keeps a student's
 * text size, contrast and motion on their account (`settings/me`,
 * SCRUM-226). A /me learner's role is "student" too, but `settings/me`
 * answers a /me account 403 `school_account_required` (`account_scope.py`,
 * e074d67). So for a /me account the provider never asks or writes it: the
 * device keeps the three, as it does for staff, and no first screen is held
 * for an answer that cannot come.
 *
 * The school's hold (SCRUM-228) is untouched, and
 * `AccessibilityContext.dom.test.tsx` keeps it. The last case here is the
 * school's too: an account the server has named "school" is still asked.
 */

const signIn = (userId: string, accountType?: AccountType) =>
  setSession({
    token: `tok-${userId}`,
    expiresAt: new Date(Date.now() + 3600_000).toISOString(),
    userId,
    role: "student",
    ...(accountType ? { accountType } : {}),
  });

/** What each `setReducedMotion` resolved: kept, or not. */
let kept: boolean[] = [];

function Probe() {
  const a11y = useAccessibility();
  return (
    <div>
      <span data-testid="motion">{String(a11y.reducedMotion)}</span>
      <button
        type="button"
        onClick={() =>
          void a11y.setReducedMotion(true).then((ok) => {
            kept.push(ok);
          })
        }
      >
        calm
      </button>
    </div>
  );
}

const renderProbe = () =>
  render(
    <AccessibilityProvider>
      <Probe />
    </AccessibilityProvider>,
  );
const held = () => document.documentElement.dataset.a11yPending;
/** The session store announces a microtask later; let it land. */
const settle = () => act(async () => {});

beforeEach(() => {
  window.localStorage.clear();
  clearSession();
  kept = [];
  personalGet.mockReset();
  personalGet.mockResolvedValue({ userId: "x", preferences: {} });
  personalUpdate.mockReset();
  personalUpdate.mockResolvedValue({ userId: "x", preferences: {} });
});

afterEach(() => {
  cleanup();
  window.localStorage.clear();
  clearSession();
  delete document.documentElement.dataset.a11yPending;
});

describe("a /me learner's accessibility settings", () => {
  it("asks the account nothing, and holds no screen, when a /me learner signs in", async () => {
    renderProbe();
    await settle();

    await act(async () => signIn("me-1", "individual"));
    await settle();

    expect(personalGet).not.toHaveBeenCalled();
    expect(held()).toBeUndefined();
  });

  it("asks the account nothing on a page that opens with a /me session stored", async () => {
    signIn("me-2", "individual");
    renderProbe();
    await settle();

    expect(personalGet).not.toHaveBeenCalled();
  });

  it("keeps a /me learner's choice on this device, and says so", async () => {
    signIn("me-3", "individual");
    renderProbe();
    await settle();

    await act(async () => screen.getByText("calm").click());

    expect(personalUpdate).not.toHaveBeenCalled();
    expect(kept).toEqual([true]);
    expect(screen.getByTestId("motion").textContent).toBe("true");
    expect(
      JSON.parse(window.localStorage.getItem("nevo:a11y:me-3") ?? "{}"),
    ).toMatchObject({ reducedMotion: true });
  });

  it("shows the screen the moment a sign-in turns out to be /me's", async () => {
    // /me's door stores the token, then asks `GET /auth/me` which kind of
    // account it is and stores that with it (`storeMeSession`). In between,
    // the session is a student's with no account type, and a hold opens.
    personalGet.mockReturnValue(new Promise(() => {}));
    renderProbe();
    await settle();
    await act(async () => signIn("me-4"));
    expect(held()).toBe("true");

    await act(async () => signIn("me-4", "individual"));

    expect(held()).toBeUndefined();
  });

  it("still asks the account, and holds the screen, for an account named a school's", async () => {
    personalGet.mockReturnValue(new Promise(() => {}));
    renderProbe();
    await settle();

    await act(async () => signIn("school-1", "school"));

    expect(personalGet).toHaveBeenCalledOnce();
    expect(held()).toBe("true");
  });
});
