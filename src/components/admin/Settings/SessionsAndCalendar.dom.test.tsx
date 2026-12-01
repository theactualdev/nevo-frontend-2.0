import { describe, expect, it, vi, beforeEach } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { visibleText } from "@/test/visibleText";
import { AccountSettings } from "./AccountSettings";

/**
 * Two states on the sessions list, both of which cost an admin something.
 *
 * Signing a device out fired on the first press and named no consequence -
 * and every row reads "Another device", because the contract carries no
 * device name at all. One misread row ends the session someone is working in.
 *
 * And a single session rendered as a one-row list with nothing to do on it,
 * where the answer an admin wants is simply that there is nowhere else signed
 * in as them.
 */

const sessions = vi.fn();
const endSession = vi.fn();
const endOthers = vi.fn();

vi.mock("@/lib/api/auth", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/api/auth")>();
  return {
    ...actual,
    authApi: {
      ...actual.authApi,
      sessions: () => sessions(),
      endSession: (id: string) => endSession(id),
      endOtherSessions: () => endOthers(),
    },
  };
});

vi.mock("@/lib/api/permissions", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/api/permissions")>();
  return {
    ...actual,
    permissionsApi: { ...actual.permissionsApi, me: async () => ({ scopes: [] }) },
  };
});

vi.mock("@/lib/api/users", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/api/users")>();
  return {
    ...actual,
    usersApi: {
      ...actual.usersApi,
      me: async () => ({
        id: "u1",
        email: "head@brightgate.edu.ng",
        firstName: "Folake",
        lastName: "Adebayo",
        displayName: "Folake Adebayo",
        role: "admin",
      }),
    },
  };
});

const session = (id: string, current: boolean, active = true) => ({
  id,
  current,
  active,
  lastSeenAt: "2026-09-15T09:00:00Z",
});

beforeEach(() => {
  sessions.mockReset();
  endSession.mockReset();
  endSession.mockResolvedValue(undefined);
  endOthers.mockReset();
  endOthers.mockResolvedValue(undefined);
});

function button(container: HTMLElement, label: string) {
  return Array.from(container.querySelectorAll("button")).find(
    (b) => (b.textContent ?? "").trim() === label,
  );
}

describe("signing a device out", () => {
  it("asks first, and says what happens", async () => {
    sessions.mockResolvedValue([session("s1", true), session("s2", false)]);
    const { container } = render(<AccountSettings />);
    await waitFor(() => expect(visibleText(container)).toMatch(/Another device/));

    fireEvent.click(button(container, "End it")!);
    // SCRUM-99's END ONE line, word for word (backlog 23).
    await waitFor(() =>
      expect(visibleText(container)).toMatch(/Whoever is using that device will be asked to sign in again\./),
    );
    expect(visibleText(container)).not.toMatch(/Nothing of theirs is lost/);
    // Nothing has happened yet.
    expect(endSession).not.toHaveBeenCalled();
  });

  it("only ends it on the confirm", async () => {
    sessions.mockResolvedValue([session("s1", true), session("s2", false)]);
    const { container } = render(<AccountSettings />);
    await waitFor(() => expect(visibleText(container)).toMatch(/Another device/));

    fireEvent.click(button(container, "End it")!);
    await waitFor(() => expect(button(container, "Sign it out")).toBeTruthy());
    fireEvent.click(button(container, "Sign it out")!);
    await waitFor(() => expect(endSession).toHaveBeenCalledWith("s2"));
  });

  it("backs out without ending anything", async () => {
    sessions.mockResolvedValue([session("s1", true), session("s2", false)]);
    const { container } = render(<AccountSettings />);
    await waitFor(() => expect(visibleText(container)).toMatch(/Another device/));

    fireEvent.click(button(container, "End it")!);
    await waitFor(() => expect(button(container, "Keep it")).toBeTruthy());
    fireEvent.click(button(container, "Keep it")!);
    await waitFor(() =>
      expect(visibleText(container)).not.toMatch(/will be signed out/),
    );
    expect(endSession).not.toHaveBeenCalled();
  });
});

/*
 * T18 (backend b9142de): each session is named by what it was opened on,
 * "{browser} on {device}" as D12c draws it, with "This device" beside the
 * one asking. A session the server could not name keeps our words.
 */
describe("naming a device", () => {
  it("says the browser and the device, and marks this one", async () => {
    sessions.mockResolvedValue([
      { ...session("s1", true), browser: "Chrome", device: "Windows PC" },
      { ...session("s2", false), browser: "Safari", device: "iPad" },
    ]);
    const { container } = render(<AccountSettings />);

    await waitFor(() => expect(visibleText(container)).toMatch(/Safari on iPad/));
    expect(visibleText(container)).toMatch(/Chrome on Windows PC\s*This device/);
    expect(visibleText(container)).not.toMatch(/Another device/);
  });

  it("keeps our words for a session it could not name", async () => {
    sessions.mockResolvedValue([session("s1", true), { ...session("s2", false), browser: null, device: null }]);
    const { container } = render(<AccountSettings />);

    await waitFor(() => expect(visibleText(container)).toMatch(/Another device/));
  });
});

describe("a single session", () => {
  it("answers the question instead of listing one row", async () => {
    sessions.mockResolvedValue([session("s1", true)]);
    const { container } = render(<AccountSettings />);
    await waitFor(() =>
      expect(visibleText(container)).toMatch(/You.re only signed in on this device\./),
    );
    // D12c's words, both lines (backlog 71).
    expect(visibleText(container)).toMatch(/Anything else you sign in on will appear here\./);
    expect(visibleText(container)).not.toMatch(/last active/i);
    expect(visibleText(container)).not.toMatch(/This device/);
    expect(button(container, "Sign out everywhere else")).toBeUndefined();
  });

  it("leaves out a device that has been signed out (audit, 2 Nov)", async () => {
    // The read returns revoked sessions too, as `active: false`.
    sessions.mockResolvedValue([session("s1", true), session("s2", false, false)]);
    const { container } = render(<AccountSettings />);
    await waitFor(() =>
      expect(visibleText(container)).toMatch(/You.re only signed in on this device\./),
    );
    expect(button(container, "End it")).toBeUndefined();
  });

  it("still lists them once there is more than one", async () => {
    sessions.mockResolvedValue([session("s1", true), session("s2", false)]);
    const { container } = render(<AccountSettings />);
    await waitFor(() => expect(visibleText(container)).toMatch(/This device/));
    expect(visibleText(container)).not.toMatch(/You.re only signed in on this device\./);
  });

  it("does not claim a single session when the read failed", async () => {
    // An empty list is "we could not tell you", not "you are signed in once".
    sessions.mockResolvedValue([]);
    const { container } = render(<AccountSettings />);
    await waitFor(() =>
      expect(visibleText(container)).toMatch(/couldn't read where you're signed in/),
    );
    expect(visibleText(container)).not.toMatch(/You.re only signed in on this device\./);
  });

  it("offers a retry when the read fails, and says nothing while it is out", async () => {
    let fail!: (e: unknown) => void;
    sessions.mockReturnValue(new Promise((_, r) => (fail = r)));
    const { container } = render(<AccountSettings />);
    // The section must be on the page for its silence to mean anything.
    await screen.findByText("Where you're signed in");
    expect(visibleText(container)).not.toMatch(/couldn't read where you're signed in/);
    fail(new Error("down"));
    await waitFor(() => expect(visibleText(container)).toMatch(/couldn't read where you're signed in/));
    sessions.mockResolvedValue([session("s1", true)]);
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    await waitFor(() => expect(visibleText(container)).toMatch(/You.re only signed in on this device\./));
  });
});

describe("when signing a device out does not go through", () => {
  it("keeps the confirm open and says nothing changed", async () => {
    sessions.mockResolvedValue([session("s1", true), session("s2", false)]);
    endSession.mockRejectedValue(new Error("500"));
    const { container } = render(<AccountSettings />);
    await waitFor(() => expect(visibleText(container)).toMatch(/Another device/));

    fireEvent.click(button(container, "End it")!);
    await waitFor(() => expect(button(container, "Sign it out")).toBeTruthy());
    fireEvent.click(button(container, "Sign it out")!);
    await waitFor(() =>
      expect(visibleText(container)).toMatch(/didn.t sign it out, and nothing has changed/),
    );
    // Still there to try again - closing it is what success looks like.
    expect(button(container, "Sign it out")).toBeTruthy();
  });

  it("says when signing out everywhere else failed", async () => {
    sessions.mockResolvedValue([session("s1", true), session("s2", false)]);
    endOthers.mockRejectedValue(new Error("500"));
    const { container } = render(<AccountSettings />);
    await waitFor(() => expect(button(container, "Sign out everywhere else")).toBeTruthy());
    fireEvent.click(button(container, "Sign out everywhere else")!);
    await waitFor(() =>
      expect(visibleText(container)).toMatch(/didn.t sign anything out, and nothing has changed/),
    );
  });

  it("says this device stayed signed in when everywhere else is done", async () => {
    sessions.mockResolvedValueOnce([session("s1", true), session("s2", false)]);
    // The re-read still returns the ended session, signed out.
    sessions.mockResolvedValue([session("s1", true), session("s2", false, false)]);
    const { container } = render(<AccountSettings />);
    await waitFor(() => expect(button(container, "Sign out everywhere else")).toBeTruthy());
    fireEvent.click(button(container, "Sign out everywhere else")!);
    await waitFor(() =>
      expect(visibleText(container)).toMatch(/Every other session is signed out. You.re still signed in here/),
    );
    // And the ended row doesn't come back with its button.
    expect(button(container, "Sign out everywhere else")).toBeUndefined();
    expect(button(container, "End it")).toBeUndefined();
  });
});

/*
 * D12c (backlog 2): "This device" first, the rest in the server's order, and
 * the frame's own line under them - not a paraphrase.
 */
describe("where you're signed in, as D12c draws it", () => {
  it("lists this device first, whatever order the server sends", async () => {
    sessions.mockResolvedValue([session("s2", false), session("s1", true), session("s3", false)]);
    const { container } = render(<AccountSettings />);
    await waitFor(() => expect(visibleText(container)).toMatch(/This device/));
    const rows = visibleText(container).match(/This device|Another device/g);
    expect(rows).toEqual(["This device", "Another device", "Another device"]);
  });

  it("says D12c's line under the rows, in its words", async () => {
    sessions.mockResolvedValue([session("s1", true), session("s2", false)]);
    const { container } = render(<AccountSettings />);
    await waitFor(() =>
      expect(visibleText(container)).toMatch(/Don.t recognise one\? End it here, then change your password\./),
    );
    expect(visibleText(container)).not.toMatch(/not what device it is on/);
  });
});
