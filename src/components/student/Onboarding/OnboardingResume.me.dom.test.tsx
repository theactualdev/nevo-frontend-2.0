import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { LearnerRouteProvider } from "@/components/student/learnerRoute";
import { OnboardingResume } from "./OnboardingResume";
import { clearSession, setSession } from "@/lib/auth/session";

/**
 * ONBOARDING ON /ME (plan 2 Dec, student lane item 3).
 *
 * A /me learner is signed in before onboarding starts - sign-up and the
 * emailed code made the account - so /me runs the flow that finishes
 * onboarding for an account that exists, on /me's doors. The Individual
 * Learner folder draws one way through it:
 * 07 → 08 → 08a → 09 → 10 → 09b → 10 → 09c → 10 → 13 → 16 → into the app.
 *
 *  - The frames are the school's, byte for byte. 07 is drawn in one variant,
 *    the manual path's: /me has one way in.
 *  - Module 4 is not asked: the server holds the domain probe `unavailable`
 *    and done for a /me learner (`learning_readiness`, e074d67).
 *  - 07 opens a run with nothing done yet. A run picked up part way opens on
 *    what is left, as the school's resume does.
 *  - Every run that finishes the baseline closes on 13 and 16: on /me it is
 *    the end of onboarding, whichever sitting it comes in.
 *  - Where readiness names a lesson to go back to, it names it in the
 *    school's words, `/student/lessons/<id>` (ME-K6). On /me that lesson is
 *    `/me/lessons/<id>`.
 */

const { replace, readiness, next, flushPendingBaseline, trackEvent, flush } = vi.hoisted(
  () => ({
    replace: vi.fn(),
    readiness: vi.fn(),
    next: vi.fn(),
    flushPendingBaseline: vi.fn(),
    trackEvent: vi.fn(),
    flush: vi.fn(),
  }),
);
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace, back: vi.fn() }),
}));
vi.mock("@/hooks", () => ({
  useSignals: () => ({ trackEvent, flush }),
}));
vi.mock("@/lib/api/probe", async (orig) => ({
  ...(await orig<typeof import("@/lib/api/probe")>()),
  probeApi: { readiness, next },
}));
vi.mock("@/lib/profiling/pendingBaseline", () => ({ flushPendingBaseline }));
vi.mock("@/components/student/Profiling/ProfilingFlow", () => ({
  ProfilingFlow: ({ onDone }: { onDone: (run: string | null) => void }) => (
    <button onClick={() => onDone("run-me")}>after profiling</button>
  ),
}));
vi.mock("./TransitionScreen", () => ({
  TransitionScreen: ({ path, onDone }: { path?: string; onDone: () => void }) => (
    <button data-path={path ?? "(default)"} onClick={onDone}>
      after the transition
    </button>
  ),
}));
vi.mock("@/components/student/Profiling/ProfilingIntro", () => ({
  ProfilingIntro: ({ mode, onContinue }: { mode: string; onContinue: () => void }) => (
    <button data-mode={mode} onClick={onContinue}>
      after profiling complete
    </button>
  ),
}));
vi.mock("./YoureInScreen", () => ({
  YoureInScreen: ({ onDone }: { onDone: () => void }) => (
    <button onClick={onDone}>after you&apos;re in</button>
  ),
}));

const LESSON = "0b6d3a4e-8f7c-4c1a-9d2e-5f6a7b8c9d0e";

/** Readiness as the server sends it to a /me learner: Module 4 held unavailable. */
function meReadiness(done: Record<string, boolean>, returnTo?: string) {
  const baseline = ["grid_span", "pattern_flanker", "sentence_dot"].map((id) => ({
    id,
    completed: done[id] ?? false,
    status: done[id] ? ("completed" as const) : ("pending" as const),
  }));
  const modules = [
    ...baseline,
    { id: "domain_probe", completed: true, status: "unavailable" as const },
  ];
  return {
    complete: modules.every((m) => m.completed),
    modules,
    subjects: [],
    nextModule: modules.find((m) => !m.completed)?.id ?? null,
    probeSubjectId: null,
    ...(returnTo ? { returnTo } : {}),
  };
}
const FRESH = meReadiness({});
const PART_WAY = meReadiness({ grid_span: true });
const DONE = meReadiness({ grid_span: true, pattern_flanker: true, sentence_dot: true });

const onMe = ({ children }: { children: ReactNode }) => (
  <LearnerRouteProvider route="me">{children}</LearnerRouteProvider>
);

function renderOnMe(props: { returnTo?: string } = {}) {
  return render(<OnboardingResume {...props} />, { wrapper: onMe });
}

async function press(name: string) {
  fireEvent.click(await screen.findByRole("button", { name }));
}

beforeEach(() => {
  clearSession();
  window.sessionStorage.clear();
  setSession({
    token: "tok-me",
    expiresAt: new Date(Date.now() + 60 * 60 * 1000).toISOString(),
    userId: "learner-1",
    role: "student",
  });
  flushPendingBaseline.mockResolvedValue(true);
});

afterEach(() => {
  cleanup();
  clearSession();
  window.sessionStorage.clear();
  vi.clearAllMocks();
});

describe("a /me learner's first run", () => {
  it("opens on the transition, in the manual path's variant, before the first activity", async () => {
    readiness.mockResolvedValue(FRESH);
    renderOnMe();

    const transition = await screen.findByRole("button", { name: "after the transition" });
    expect(transition.getAttribute("data-path")).toBe("manual");
    expect(screen.queryByRole("button", { name: "after profiling" })).toBeNull();

    fireEvent.click(transition);
    expect(await screen.findByRole("button", { name: "after profiling" })).toBeTruthy();
  });

  it("closes on Profiling Complete and You're In, then goes to /me's Home", async () => {
    readiness.mockResolvedValue(FRESH);
    renderOnMe();
    await press("after the transition");
    await press("after profiling");

    const complete = await screen.findByRole("button", { name: "after profiling complete" });
    expect(complete.getAttribute("data-mode")).toBe("complete");
    expect(replace).not.toHaveBeenCalled();
    fireEvent.click(complete);

    await press("after you're in");
    await waitFor(() => expect(replace).toHaveBeenCalledWith("/me/home"));
    expect(replace).toHaveBeenCalledTimes(1);
  });

  it("sends the learner's trials once the run ends, for this learner", async () => {
    readiness.mockResolvedValue(FRESH);
    renderOnMe();
    await press("after the transition");
    await press("after profiling");

    await waitFor(() => expect(flushPendingBaseline).toHaveBeenCalledWith("learner-1", "run-me"));
  });

  it("never asks Module 4, which the server holds unavailable on /me", async () => {
    readiness.mockResolvedValue(FRESH);
    renderOnMe();
    await press("after the transition");
    await press("after profiling");
    await press("after profiling complete");
    await press("after you're in");

    await waitFor(() => expect(replace).toHaveBeenCalledWith("/me/home"));
    expect(next).not.toHaveBeenCalled();
  });
});

describe("a /me learner picked up part way", () => {
  it("goes straight to what is left, with no transition", async () => {
    readiness.mockResolvedValue(PART_WAY);
    renderOnMe();

    expect(await screen.findByRole("button", { name: "after profiling" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "after the transition" })).toBeNull();
  });

  it("closes on Profiling Complete and You're In too, then goes to /me's Home", async () => {
    readiness.mockResolvedValue(PART_WAY);
    renderOnMe();
    await press("after profiling");
    await press("after profiling complete");
    await press("after you're in");

    await waitFor(() => expect(replace).toHaveBeenCalledWith("/me/home"));
  });

  it("goes to /me's Home with nothing drawn when the server says it is all done", async () => {
    readiness.mockResolvedValue(DONE);
    renderOnMe();

    await waitFor(() => expect(replace).toHaveBeenCalledWith("/me/home"));
    expect(screen.queryByRole("button")).toBeNull();
  });

  it("offers /me's lessons, not the school's, when readiness cannot be read", async () => {
    readiness.mockRejectedValue(new Error("offline"));
    renderOnMe();

    await press("Go back");
    expect(replace).toHaveBeenCalledWith("/me/lessons");
  });
});

describe("the way back on /me", () => {
  it("asks about the lesson the learner was turned away from, and goes back to it", async () => {
    readiness.mockResolvedValue(FRESH);
    renderOnMe({ returnTo: `/me/lessons/${LESSON}` });
    await press("after the transition");
    await press("after profiling");
    await press("after profiling complete");
    await press("after you're in");

    expect(readiness).toHaveBeenCalledWith(LESSON);
    await waitFor(() => expect(replace).toHaveBeenCalledWith(`/me/lessons/${LESSON}`));
  });

  it("takes the lesson the server names, in /me's words, not the school's", async () => {
    readiness.mockResolvedValue(meReadiness({ grid_span: true, pattern_flanker: true, sentence_dot: true }, `/student/lessons/${LESSON}`));
    renderOnMe();

    await waitFor(() => expect(replace).toHaveBeenCalledWith(`/me/lessons/${LESSON}`));
    expect(replace).not.toHaveBeenCalledWith(expect.stringMatching(/^\/student\//));
  });

  it("sends a learner whose session has gone to /me's sign-in", async () => {
    clearSession();
    readiness.mockResolvedValue(FRESH);
    renderOnMe();

    await waitFor(() => expect(replace).toHaveBeenCalledWith("/me/sign-in"));
  });
});

/**
 * /ME'S OWN CANVAS. The school's run sits in a 768 tablet frame on a desktop
 * (`Letterbox`, D207), because the shared-device flow has no desktop
 * composition. That frame does not travel to /me (design's CLAUDE.md, 19 Nov):
 * the Individual Learner folder draws 07, the run and 13 on a desktop too.
 */
describe("a /me learner's run on a desktop", () => {
  const framed = (el: HTMLElement) => el.closest("[data-nevo-letterbox]");

  it("draws 07, the run and 13 on /me's own canvas, not in the school's tablet frame", async () => {
    readiness.mockResolvedValue(FRESH);
    renderOnMe();

    expect(framed(await screen.findByRole("button", { name: "after the transition" }))).toBeNull();
    await press("after the transition");
    expect(framed(await screen.findByRole("button", { name: "after profiling" }))).toBeNull();
    await press("after profiling");
    expect(
      framed(await screen.findByRole("button", { name: "after profiling complete" })),
    ).toBeNull();
  });

  it("draws a run picked up part way on /me's own canvas too", async () => {
    readiness.mockResolvedValue(PART_WAY);
    renderOnMe();

    expect(framed(await screen.findByRole("button", { name: "after profiling" }))).toBeNull();
  });
});
