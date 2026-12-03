import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { describe, expect, it } from "vitest";
import {
  ME_FRONTEND_SCENARIOS,
  ME_SCENARIOS,
  ME_SERVER_SCENARIOS,
  answerFrom,
  fixturesFor,
  meFetch,
  type Fixtures,
} from "./index";

describe("the /me scenario names", () => {
  it("names the backend's 48 scenarios and the 6 the server cannot seed, once each", () => {
    expect(ME_SERVER_SCENARIOS).toHaveLength(48);
    expect(ME_FRONTEND_SCENARIOS).toHaveLength(6);
    expect(new Set(ME_SCENARIOS).size).toBe(54);
  });

  it("carries the four Teslim added on 3 Dec (e074d67)", () => {
    for (const name of [
      "paid-allowance-unused",
      "checkout-left-unfinished",
      "late-payment-from-old-checkout",
      "inside-a-co-construction-block",
    ]) {
      expect(ME_SERVER_SCENARIOS).toContain(name);
    }
  });

  it("keeps the frontend-only names apart from the server's", () => {
    for (const name of ME_FRONTEND_SCENARIOS) {
      expect(ME_SERVER_SCENARIOS as readonly string[]).not.toContain(name);
    }
  });
});

describe("answerFrom", () => {
  const fixtures: Fixtures = {
    "GET /api/v1/me/usage": { tier: "free", used: 1 },
    "GET /api/v1/uploads": [{ id: "every" }],
    "GET /api/v1/uploads?unsettledOnly=true": [{ id: "unsettled" }],
    "GET /api/v1/lessons/*": { id: "any lesson" },
    "GET /api/v1/lessons/abc/*": { id: "under abc" },
    "POST /api/v1/uploads": {
      __status: 403,
      body: { detail: { code: "upload_allowance_exhausted" } },
    },
    "POST /api/v1/me/subscription/double-payment/seen": {
      __status: 204,
      body: null,
    },
  };

  it("answers a key by method and path with a 200", () => {
    expect(answerFrom(fixtures, "GET", "/api/v1/me/usage")).toEqual({
      status: 200,
      body: { tier: "free", used: 1 },
    });
  });

  it("does not answer the same path for another method", () => {
    expect(answerFrom(fixtures, "DELETE", "/api/v1/me/usage")).toBeNull();
  });

  it("reaches through the same-origin proxy's prefix", () => {
    expect(
      answerFrom(fixtures, "GET", "/api/backend/api/v1/me/usage")?.body,
    ).toEqual({ tier: "free", used: 1 });
  });

  it("prefers a key written with the query, and falls back to the bare path", () => {
    expect(
      answerFrom(fixtures, "GET", "/api/v1/uploads?unsettledOnly=true")?.body,
    ).toEqual([{ id: "unsettled" }]);
    expect(
      answerFrom(fixtures, "GET", "/api/v1/uploads?limit=25")?.body,
    ).toEqual([{ id: "every" }]);
  });

  it("matches a trailing * as a prefix, the longest prefix first", () => {
    expect(answerFrom(fixtures, "GET", "/api/v1/lessons/xyz")?.body).toEqual({
      id: "any lesson",
    });
    expect(
      answerFrom(fixtures, "GET", "/api/v1/lessons/abc/attempts")?.body,
    ).toEqual({ id: "under abc" });
  });

  it("answers {__status, body} with that status and body", () => {
    expect(answerFrom(fixtures, "POST", "/api/v1/uploads")).toEqual({
      status: 403,
      body: { detail: { code: "upload_allowance_exhausted" } },
    });
  });

  it("returns null for anything unstubbed", () => {
    expect(answerFrom(fixtures, "GET", "/api/v1/me/tiers")).toBeNull();
  });
});

describe("meFetch", () => {
  it("answers a stubbed read as JSON", async () => {
    const stub = meFetch({ "GET /api/v1/me/usage": { used: 2 } });
    const response = await stub.fetch(
      "http://localhost:3000/api/backend/api/v1/me/usage",
    );
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ used: 2 });
    expect(stub.misses).toEqual([]);
    expect(stub.calls).toEqual(["GET /api/v1/me/usage"]);
  });

  it("answers an unstubbed call 404 and records it, so a missing stub is loud", async () => {
    const stub = meFetch({});
    const response = await stub.fetch(
      "http://localhost:3000/api/backend/api/v1/me/tiers",
      { method: "GET" },
    );
    expect(response.status).toBe(404);
    expect(stub.misses).toEqual(["GET /api/v1/me/tiers"]);
  });

  it("reads the method from a Request as well as from init", async () => {
    const stub = meFetch({ "POST /api/v1/auth/logout": { __status: 204, body: null } });
    const response = await stub.fetch(
      new Request("http://localhost:3000/api/backend/api/v1/auth/logout", {
        method: "POST",
      }),
    );
    expect(response.status).toBe(204);
    expect(await response.text()).toBe("");
  });
});

describe("fixturesFor", () => {
  it("gives every scenario a fixture set, even one no slice has filled yet", () => {
    for (const name of ME_SCENARIOS) {
      expect(typeof fixturesFor(name)).toBe("object");
    }
  });
});

/*
 * THE FIXTURES NEVER REACH A LEARNER. /me renders absence as absence (rule 5):
 * a read that fails shows its nothing-state, never a stand-in. So nothing a
 * learner loads may import this folder - only tests and the e2e harness.
 */
describe("who imports the /me fixtures", () => {
  // The whole tree is read, which takes several seconds on a busy machine.
  it("is tests only", { timeout: 60_000 }, () => {
    const root = join(process.cwd(), "src");
    const offenders: string[] = [];
    const walk = (dir: string) => {
      for (const entry of readdirSync(dir)) {
        const path = join(dir, entry);
        if (statSync(path).isDirectory()) {
          walk(path);
          continue;
        }
        if (!/\.(ts|tsx)$/.test(entry) || /\.test\.(ts|tsx)$/.test(entry)) {
          continue;
        }
        if (path.startsWith(join(root, "lib", "mocks", "me"))) continue;
        if (/["']@\/lib\/mocks\/me(\/[^"']*)?["']/.test(readFileSync(path, "utf8"))) {
          offenders.push(relative(root, path));
        }
      }
    };
    walk(root);
    expect(offenders).toEqual([]);
  });
});
