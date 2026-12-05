/**
 * THE /me SCENARIO REGISTRY: one list of names, one fixture format, one
 * resolver, shared by vitest and the Playwright stub harness.
 *
 * THE NAMES ARE THE BACKEND'S. `src/nevo/harness/states.py` in
 * teslimsadiqnevo/nevo-backend-2.0, read at e074d67 (live 3 Dec 15:01Z), seeds
 * every server name below as an account on production, so a stub here and a
 * seeded account there are the same state (Lydia, 1 Dec ruling 13: the
 * backend's list is the source of truth; the frontend keeps no list of its own
 * in sync). The six frontend-only names are the states the server holds
 * nothing for - client timing and paper capture - which Teslim asked be named
 * here so a failure names its scenario rather than a line (29 Nov).
 *
 * A NEW SERVER SCENARIO IS ADDED HERE BY NAME, from states.py, never invented.
 * The backend's own `frontend/` folder (27 older names) is not read.
 *
 * THE FORMAT is the admin QA harness's:
 *   - a key is `"<METHOD> <path>"`, the path as the backend names it
 *     (`/api/v1/...`), never the proxy's `/api/backend/...`;
 *   - a key may carry a query (`"GET /api/v1/uploads?unsettledOnly=true"`),
 *     and then wins over the bare path for that exact query;
 *   - a trailing `*` matches a prefix, the longest prefix first;
 *   - a plain value is a 200 body; `{ __status, body }` is any other status,
 *     an error or a 201/202/204.
 * Anything unstubbed is answered 404 and recorded, so a missing stub is loud.
 *
 * NEVER IMPORTED BY ANYTHING A LEARNER LOADS. /me renders absence as absence
 * (rule 5); a fixture standing in for a failed read would be the gap filled.
 * `index.test.ts` holds that.
 */

import { accountSlice } from "./account";
import { billingSlice } from "./billing";
import { learningSlice } from "./learning";
import { librarySlice } from "./library";

/** Seeded on production, by name, at backend e074d67. */
export const ME_SERVER_SCENARIOS = [
  // Account.
  "january-learner-nothing-yet",
  "unverified",
  "locked-out",
  "under-18-guardian-waiting",
  "under-18-no-guardian-named",
  "under-18-guardian-past-fourteen-days",
  "under-18-guardian-consented",
  "guardian-consents-mid-lesson",
  // Tier and allowance.
  "free-partly-used",
  "free-exhausted",
  "free-day-before-reset",
  "standard-running",
  "standard-exhausted",
  "standard-day-before-reset",
  "full-running",
  "paid-allowance-unused",
  "full-exhausted-asks-for-more",
  // Payment.
  "taking-payment",
  "checkout-left-unfinished",
  "payment-confirming",
  "return-from-paystack-confirming",
  "return-from-paystack-abandoned",
  "return-from-paystack-failed",
  "return-from-paystack-paid",
  "late-payment-from-old-checkout",
  "paid-twice-through-abandoned-page",
  // Renewal.
  "renewal-first-reminder-due",
  "renewal-lapse-notice-due",
  "lapsed-to-free",
  // Material.
  "lesson-waiting-part-way",
  "finished-everything",
  "upload-parsing-and-not-prepared",
  "hard-refusal-on-own-upload",
  "flagged-passage-released",
  "hard-refusal-on-generated-material",
  // Mechanism.
  "lesson-no-co-construction",
  "lesson-one-co-construction-block",
  "lesson-mostly-co-construction",
  "inside-a-co-construction-block",
  // Prerequisites and corpus.
  "prerequisite-held-back",
  "prerequisite-met",
  "subject-with-no-grounding",
  // Mastery.
  "progress-locked-on-free",
  "mastery-absent-on-every-level",
  "mastery-every-state",
  // Calibration.
  "calibration-after-lesson",
  // Interactions.
  "exhausted-while-payment-confirming",
  "confirming-while-renewal-due",
] as const;

/** States the server holds nothing for, so only a stub can draw them. */
export const ME_FRONTEND_SCENARIOS = [
  "check-long-hold",
  "paper-capture-unreadable-photo",
  "paper-capture-person-in-photo",
  "paper-capture-working-unfinished",
  "paper-capture-send-failed",
  "co-construction-interrupted-by-long-hold",
] as const;

export type MeServerScenario = (typeof ME_SERVER_SCENARIOS)[number];
export type MeFrontendScenario = (typeof ME_FRONTEND_SCENARIOS)[number];
export type MeScenario = MeServerScenario | MeFrontendScenario;

export const ME_SCENARIOS: readonly MeScenario[] = [
  ...ME_SERVER_SCENARIOS,
  ...ME_FRONTEND_SCENARIOS,
];

/** Any status but a plain 200, with its body. */
export interface FixtureStatus {
  __status: number;
  body: unknown;
}

/** `"<METHOD> <path>"` to a 200 body, or to `{ __status, body }`. */
export type Fixtures = Record<string, unknown>;

/** What one scenario's slice of an area answers. */
export type MeSlice = Partial<Record<MeScenario, Fixtures>>;

export interface FixtureAnswer {
  status: number;
  body: unknown;
}

const PROXY_PREFIX = "/api/backend";

function isFixtureStatus(value: unknown): value is FixtureStatus {
  return (
    !!value &&
    typeof value === "object" &&
    Object.prototype.hasOwnProperty.call(value, "__status") &&
    typeof (value as { __status: unknown }).__status === "number"
  );
}

/** The backend path and query of a URL, with the proxy's prefix taken off. */
function locate(url: string): { path: string; search: string } {
  const parsed = new URL(url, "http://fixtures.invalid");
  let path = parsed.pathname;
  if (path === PROXY_PREFIX || path.startsWith(`${PROXY_PREFIX}/`)) {
    path = path.slice(PROXY_PREFIX.length) || "/";
  }
  return { path, search: parsed.search };
}

function own(fixtures: Fixtures, key: string): boolean {
  return Object.prototype.hasOwnProperty.call(fixtures, key);
}

/**
 * The fixture that answers one request, or null when nothing does.
 *
 * Exact with the query, then exact on the path, then the longest `*` prefix.
 */
export function answerFrom(
  fixtures: Fixtures,
  method: string,
  url: string,
): FixtureAnswer | null {
  const { path, search } = locate(url);
  const key = `${method.toUpperCase()} ${path}`;
  let found: string | null = null;
  if (search && own(fixtures, key + search)) found = key + search;
  else if (own(fixtures, key)) found = key;
  else {
    let longest = -1;
    for (const candidate of Object.keys(fixtures)) {
      if (!candidate.endsWith("*")) continue;
      const prefix = candidate.slice(0, -1);
      if (key.startsWith(prefix) && prefix.length > longest) {
        longest = prefix.length;
        found = candidate;
      }
    }
  }
  if (found === null) return null;
  const value = fixtures[found];
  return isFixtureStatus(value)
    ? { status: value.__status, body: value.body }
    : { status: 200, body: value };
}

/** Statuses a Response may not carry a body with. */
const NO_BODY = new Set([204, 205, 304]);

/**
 * A `fetch` that answers from fixtures, for `vi.stubGlobal("fetch", ...)`.
 *
 * `calls` and `misses` are `"<METHOD> <path><query>"`, in order. A test that
 * asserts `misses` is empty proves the screen asked for nothing it was not
 * given an answer to.
 */
export function meFetch(fixtures: Fixtures): {
  fetch: (input: RequestInfo | URL, init?: RequestInit) => Promise<Response>;
  calls: string[];
  misses: string[];
} {
  const calls: string[] = [];
  const misses: string[] = [];
  const fetch = async (
    input: RequestInfo | URL,
    init?: RequestInit,
  ): Promise<Response> => {
    const url =
      typeof input === "string"
        ? input
        : input instanceof URL
          ? input.href
          : input.url;
    const method = (
      init?.method ?? (typeof input === "object" && "method" in input ? input.method : "GET")
    ).toUpperCase();
    const { path, search } = locate(url);
    const label = `${method} ${path}${search}`;
    calls.push(label);
    const answer = answerFrom(fixtures, method, url);
    if (!answer) {
      misses.push(label);
      return new Response(
        JSON.stringify({
          detail: { code: "fixture_missing", message: `No fixture for ${label}` },
        }),
        { status: 404, headers: { "Content-Type": "application/json" } },
      );
    }
    if (NO_BODY.has(answer.status)) {
      return new Response(null, { status: answer.status });
    }
    return new Response(JSON.stringify(answer.body), {
      status: answer.status,
      headers: { "Content-Type": "application/json" },
    });
  };
  return { fetch, calls, misses };
}

const SLICES: readonly MeSlice[] = [
  accountSlice,
  learningSlice,
  librarySlice,
  billingSlice,
];

/**
 * Everything one scenario answers, merged from each area's slice. A scenario
 * no slice has filled yet answers nothing, and every call it makes is a miss.
 */
export function fixturesFor(name: MeScenario): Fixtures {
  return Object.assign({}, ...SLICES.map((slice) => slice[name] ?? {}));
}
