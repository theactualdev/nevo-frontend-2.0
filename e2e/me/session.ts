import { expect, test, type APIRequestContext, type Page } from "@playwright/test";
import { ACCOUNT_COOKIE, ROLE_COOKIE, SESSION_KEY } from "../../src/lib/auth/session";
import { serverFailure } from "../serverFailure";

/**
 * SIGNING IN AS ONE OF /ME'S SEEDED SCENARIOS (plan section E, row by row).
 *
 * Teslim seeds one account per scenario (`states.py`). Their sign-ins arrive
 * as ONE CI secret, `ME_SCENARIO_ACCOUNTS` (ME-R9): JSON keyed by the
 * scenario's name exactly, `{ "free-partly-used": { "email", "password" } }`.
 * No agent opens the sheet they come from, and nothing here ever prints a
 * value from it: not in a title, an annotation, a log or a failure message.
 * Only the scenario's NAME is ever said.
 *
 * Every spec skips a scenario whose account is not there:
 *
 *     test.skip(!scenarioAccount("free-partly-used"), "free-partly-used: no account in ME_SCENARIO_ACCOUNTS");
 *
 * ONE SPEC FILE PER SCENARIO ACCOUNT. A sign-in replaces that account's
 * previous session (`replacedSession`), so two files signing in as the same
 * scenario kill each other's session mid-walk, which reads exactly like a
 * product bug. Agreed 5 Dec: `me-billing.spec.ts` owns rows 5 and 7, the
 * teacher lane's suite owns the rest. Until `playwright.config.ts` runs one
 * worker when this secret is set, each file runs `mode: "serial"`.
 *
 * READ-ONLY. Signing in is the one write, and it is the server's own. The
 * section E never-list holds in every spec that uses this: no sign-up, no
 * upload, no check answered, no prediction, no checkout started, no guardian
 * invite or consent, and no "Got it" on the two-months notice.
 */

const API = process.env.E2E_API_BASE ?? "https://api.nevolearning.com";

export interface ScenarioAccount {
  email: string;
  password: string;
}

/**
 * The seeded sign-in for a scenario, or null when `ME_SCENARIO_ACCOUNTS` is
 * unset, is not JSON, or has no usable entry under that exact name. Never
 * throws and never logs: a malformed secret skips the scenario, as a missing
 * one does.
 */
export function scenarioAccount(name: string): ScenarioAccount | null {
  const raw = process.env.ME_SCENARIO_ACCOUNTS;
  if (!raw) return null;
  let all: unknown;
  try {
    all = JSON.parse(raw);
  } catch {
    return null;
  }
  if (!all || typeof all !== "object" || Array.isArray(all)) return null;
  if (!Object.prototype.hasOwnProperty.call(all, name)) return null;
  const entry: unknown = (all as Record<string, unknown>)[name];
  if (!entry || typeof entry !== "object") return null;
  const { email, password } = entry as Record<string, unknown>;
  if (typeof email !== "string" || !email.trim()) return null;
  if (typeof password !== "string" || !password) return null;
  return { email: email.trim(), password };
}

/** What a spec may need after signing in: the bearer, for reading the API directly. */
export interface MeSignedIn {
  token: string;
}

/**
 * Sign a scenario's account in through the API and plant the session before
 * the first paint, as `storeMeSession` would have left it: the session in
 * localStorage, the role cookie and the account cookie. The account cookie is
 * what the route guard (`proxy.ts`) keeps a /me session on /me with: without
 * it a /me learner reads as a school child.
 *
 * The account type comes from `GET /auth/me`, as the app's own sign-in takes
 * it, and must be "individual": a school account under a scenario's name is a
 * wrong secret, and is said so rather than walked.
 *
 * Call it before the page's first `goto`, in a test or a hook. A scenario
 * without an account is the spec's to skip; reaching here without one fails.
 */
export async function signInAs(
  page: Page,
  request: APIRequestContext,
  scenario: string,
): Promise<MeSignedIn> {
  const account = scenarioAccount(scenario);
  if (!account) {
    throw new Error(
      `${scenario}: no account in ME_SCENARIO_ACCOUNTS. Skip the test before signing in.`,
    );
  }

  const res = await request.post(`${API}/api/v1/auth/login/password`, { data: account });
  // `serverFailure` says nothing below 500: a 4xx body can echo what was sent.
  expect(
    res.ok(),
    `${scenario}: could not sign in (${res.status()}).${(await serverFailure(res)) || " Check its entry in ME_SCENARIO_ACCOUNTS."}`,
  ).toBeTruthy();
  const login = (await res.json()) as {
    accessToken?: string;
    expiresAt?: string;
    userId?: string;
    role?: string;
  };
  expect(
    login.accessToken && login.expiresAt && login.userId && login.role,
    `${scenario}: the sign-in answered without a session - has LoginResponse changed?`,
  ).toBeTruthy();
  const token = login.accessToken!;

  const me = await request.get(`${API}/api/v1/auth/me`, {
    headers: { Authorization: `Bearer ${token}` },
  });
  expect(
    me.ok(),
    `${scenario}: GET /auth/me refused its own new session (${me.status()}).${await serverFailure(me)}`,
  ).toBeTruthy();
  const { accountType } = (await me.json()) as { accountType?: unknown };
  expect(
    accountType,
    `${scenario}: not a /me account - its entry in ME_SCENARIO_ACCOUNTS names some other account`,
  ).toBe("individual");

  const session = {
    token,
    expiresAt: login.expiresAt!,
    userId: login.userId!,
    role: login.role!,
    accountType: "individual",
  };
  const url = test.info().project.use.baseURL || "http://localhost:3100";
  const expires = Date.parse(session.expiresAt);
  const lasting = Number.isNaN(expires) ? {} : { expires: Math.floor(expires / 1000) };
  await page.context().addCookies([
    { name: ROLE_COOKIE, value: session.role, url, ...lasting },
    { name: ACCOUNT_COOKIE, value: session.accountType, url, ...lasting },
  ]);
  // Before the first paint: a /me page that mounts signed out is sent to the door.
  await page.addInitScript(
    ([key, value]) => window.localStorage.setItem(key, value),
    [SESSION_KEY, JSON.stringify(session)] as const,
  );
  return { token };
}
