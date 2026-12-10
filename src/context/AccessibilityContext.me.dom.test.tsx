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
 * A /ME LEARNER'S SETTINGS ARE KEPT ON THEIR ACCOUNT, AS A SCHOOL CHILD'S ARE.
 *
 * The provider sits at the root, above every route, and keeps a student's
 * text size, contrast and motion on their account (`settings/me`,
 * SCRUM-226). A /me learner's role is "student" too, and since e820f78
 * `settings/me` answers a /me account (ME-K1, `account_scope.py`). So a /me
 * learner's three are asked for at sign-in, held for on a device that has
 * none of theirs (SCRUM-228), and written to the account, with "Saved" said
 * only once the write lands.
 *
 * The school's own cases stay in `AccessibilityContext.dom.test.tsx`. The
 * last case here is the school's too: an account the server has named
 * "school" is asked, as it always was.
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
  it("asks the account, and holds the screen, when a /me learner signs in on a device with none of theirs", async () => {
    personalGet.mockReturnValue(new Promise(() => {}));
    renderProbe();
    await settle();

    await act(async () => signIn("me-1", "individual"));

    expect(personalGet).toHaveBeenCalledOnce();
    expect(held()).toBe("true");
  });

  it("takes the account's choices on a page that opens with a /me session stored", async () => {
    personalGet.mockResolvedValue({
      userId: "me-2",
      preferences: { accessibility: { reducedMotion: true } },
    });
    signIn("me-2", "individual");
    renderProbe();
    await settle();

    expect(personalGet).toHaveBeenCalledOnce();
    expect(screen.getByTestId("motion").textContent).toBe("true");
  });

  it("keeps a /me learner's choice on their account, and says so once it is kept", async () => {
    signIn("me-3", "individual");
    renderProbe();
    await settle();

    await act(async () => screen.getByText("calm").click());

    expect(personalUpdate).toHaveBeenCalledWith({
      accessibility: expect.objectContaining({ reducedMotion: true }),
    });
    expect(kept).toEqual([true]);
    expect(screen.getByTestId("motion").textContent).toBe("true");
  });

  it("does not say a /me learner's choice was kept when the account refuses it", async () => {
    personalUpdate.mockRejectedValue(new Error("refused"));
    signIn("me-5", "individual");
    renderProbe();
    await settle();

    await act(async () => screen.getByText("calm").click());

    expect(kept).toEqual([false]);
    // The choice still applies on this screen; only "Saved" is withheld.
    expect(screen.getByTestId("motion").textContent).toBe("true");
  });

  it("keeps the screen held while a sign-in turns out to be /me's, until the account answers", async () => {
    // /me's door stores the token, then asks `GET /auth/me` which kind of
    // account it is and stores that with it (`storeMeSession`). The hold
    // opened by the first write is the same learner's, so it stays, and the
    // account is asked once, not again.
    let answer: (value: unknown) => void = () => {};
    personalGet.mockReturnValue(new Promise((resolve) => (answer = resolve)));
    renderProbe();
    await settle();
    await act(async () => signIn("me-4"));
    expect(held()).toBe("true");

    await act(async () => signIn("me-4", "individual"));
    expect(held()).toBe("true");
    expect(personalGet).toHaveBeenCalledOnce();

    await act(async () => answer({ userId: "me-4", preferences: {} }));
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
