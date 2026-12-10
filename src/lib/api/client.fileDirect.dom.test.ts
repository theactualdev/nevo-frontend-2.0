import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/*
 * A FILE GOES STRAIGHT TO THE API (the Hub, 10 Dec 22:03Z). Every call goes
 * through the same-origin proxy, `app/api/backend/[...path]`, a Vercel
 * Function - and Vercel refuses a function's request body over 4.5 MB with
 * its own 413 (FUNCTION_PAYLOAD_TOO_LARGE), so a lesson file over that never
 * reached the backend, on /me or the school. The API's own CORS answers the
 * production site (probed 22:06Z: nevolearning.com and www, with
 * credentials; a vercel.app preview and localhost are refused), so a body
 * that carries a file goes to it directly from there, and through the proxy
 * everywhere else. Every other call stays on the proxy.
 *
 * The page's origin is set through jsdom itself (`jsdom.reconfigure`), as a
 * browser on each site would have it.
 */

vi.mock("@/lib/auth/session", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/auth/session")>()),
  getSession: () => ({
    token: "tok-live",
    expiresAt: new Date(Date.now() + 3_600_000).toISOString(),
    userId: "teacher-1",
    role: "teacher",
  }),
  getToken: () => "tok-live",
}));

import { API_ORIGIN } from "./upstream";
import { uploadsApi } from "./uploads";
import { onboardingApi } from "./onboarding";
import { consentsApi } from "./consents";
import { usersApi } from "./users";
import { contentApi } from "./content";

const HOME = window.location.href;
const at = (origin: string) =>
  (globalThis as unknown as { jsdom: { reconfigure(o: { url: string }): void } }).jsdom.reconfigure({
    url: `${origin}/me/upload`,
  });

const sent = vi.fn<(url: string, init: RequestInit) => void>();

beforeEach(() => {
  sent.mockReset();
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string, init: RequestInit) => {
      sent(String(url), init);
      return new Response("{}", { status: 200, headers: { "Content-Type": "application/json" } });
    }),
  );
});

afterEach(() => {
  vi.unstubAllGlobals();
  at(new URL(HOME).origin);
});

const lesson = () => new File(["%PDF"], "osmosis.pdf", { type: "application/pdf" });
const urlOf = (n = 0) => sent.mock.calls[n][0];
const initOf = (n = 0) => sent.mock.calls[n][1];

describe("on the production site", () => {
  it.each(["https://nevolearning.com", "https://www.nevolearning.com"])(
    "sends a lesson file straight to the API, with the session, from %s",
    async (origin) => {
      at(origin);
      await uploadsApi.create(lesson(), "unit", "Biology");

      expect(urlOf()).toBe(`${API_ORIGIN}/api/v1/uploads`);
      expect(initOf().method).toBe("POST");
      expect(initOf().body).toBeInstanceOf(FormData);
      expect((initOf().headers as Record<string, string>).Authorization).toBe("Bearer tok-live");
      // The browser writes the multipart boundary; nothing here may set it.
      expect((initOf().headers as Record<string, string>)["Content-Type"]).toBeUndefined();
    },
  );

  it("sends a scheme of work straight to the API", async () => {
    at("https://nevolearning.com");
    await uploadsApi.batch([lesson(), lesson()], "unit");

    expect(urlOf()).toBe(`${API_ORIGIN}/api/v1/uploads/batch`);
    expect((initOf().headers as Record<string, string>).Authorization).toBe("Bearer tok-live");
  });

  it.each([
    ["a roster file", () => onboardingApi.stageImport("student", new File(["a,b"], "students.csv"))],
    [
      "a signed consent form",
      () =>
        consentsApi.recordWrittenConsent("s-1", {
          parentName: "Ngozi Okafor",
          parentRelationship: "Mother",
          signedOn: "2026-10-01",
          form: new File(["jpg"], "form.jpg", { type: "image/jpeg" }),
          consentHolderLinkId: "pl-1",
        }),
    ],
    ["a profile photo", () => usersApi.uploadProfilePhoto(new File(["jpg"], "me.jpg", { type: "image/jpeg" }))],
    ["a single document", () => contentApi.upload(lesson())],
  ])("sends %s straight to the API too: every body that carries a file", async (_, send) => {
    at("https://nevolearning.com");
    await send();

    expect(urlOf().startsWith(`${API_ORIGIN}/api/`)).toBe(true);
    expect(initOf().body).toBeInstanceOf(FormData);
  });

  it("leaves a call that names its own base where it named", async () => {
    at("https://nevolearning.com");
    const { api } = await import("./client");
    const form = new FormData();
    form.append("file", lesson());
    await api.post("/inquiries", form, { baseUrl: "/api/own" });

    expect(urlOf()).toBe("https://nevolearning.com/api/own/inquiries");
  });

  it.each([
    ["where an upload has got to", () => uploadsApi.status("u-1"), "/api/v1/uploads/u-1"],
    ["the recent uploads", () => uploadsApi.list({ limit: 20 }), "/api/v1/uploads?limit=20"],
    ["a confirm", () => uploadsApi.confirm("u-1"), "/api/v1/uploads/u-1/confirm"],
    ["a retry of pages", () => uploadsApi.retryPages("u-1", [2, 3]), "/api/v1/uploads/u-1/retry-pages"],
    [
      "a JSON post beside a file one",
      () => onboardingApi.decideMerges([{ key: "jss1", merge: true }]),
      "/api/v1/onboarding/classes/merges",
    ],
  ])("keeps %s on the proxy", async (_, call, path) => {
    at("https://nevolearning.com");
    await call();

    expect(urlOf()).toBe(`https://nevolearning.com/api/backend${path}`);
  });
});

describe("anywhere the API's CORS does not answer", () => {
  it.each([
    "https://nevo-frontend-2-0-git-check-72-theactualdev.vercel.app",
    "http://localhost:3000",
    "http://nevolearning.com",
    "https://nevolearning.com.example.test",
  ])("sends a lesson file through the proxy, as before: %s", async (origin) => {
    at(origin);
    await uploadsApi.create(lesson(), "unit");
    await uploadsApi.batch([lesson()], "unit");

    expect(urlOf(0)).toBe(`${origin}/api/backend/api/v1/uploads`);
    expect(urlOf(1)).toBe(`${origin}/api/backend/api/v1/uploads/batch`);
    expect((initOf().headers as Record<string, string>).Authorization).toBe("Bearer tok-live");
  });
});
