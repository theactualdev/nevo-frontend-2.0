import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { ApiError } from "@/lib/api/client";
import type { LearningSupportHolders } from "@/lib/api/learningSupport";

const { grant, remove, handOver } = vi.hoisted(() => ({
  grant: vi.fn(),
  remove: vi.fn(),
  handOver: vi.fn(),
}));
vi.mock("@/lib/api/learningSupport", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/api/learningSupport")>();
  return { ...actual, learningSupportApi: { ...actual.learningSupportApi, grant, remove, handOver } };
});

import { LearningSupportLine } from "./LearningSupportLine";

/**
 * D03b (design 9d0ff6b, 12 Oct): Learning Support is one permission line on a
 * person's record - a toggle, "Granted by {name} · {date}" when held, no
 * confirm step; status only on your own record; and a calm dialog when the
 * school's last holder would be removed.
 */

const GRACE = { userId: "u-grace", name: "Grace Eze" };
const THIS_YEAR = new Date().getFullYear();
const held = (over: Record<string, unknown> = {}): LearningSupportHolders => ({
  holders: [
    {
      userId: "u-grace",
      name: "Grace Eze",
      role: "other_admin",
      grantedAt: `${THIS_YEAR}-10-12T09:00:00Z`,
      grantedBy: "u-folake",
      grantedByName: "Folake Adebayo",
      ...over,
    },
  ],
  viewerHoldsIt: true,
});
const nobody: LearningSupportHolders = { holders: [], viewerHoldsIt: true };
/** Grace and another administrator both hold it, so removing Grace's goes to the server. */
const withAda = (): LearningSupportHolders => {
  const two = held();
  two.holders.push({ ...two.holders[0], userId: "u-ada", name: "Ada Obi", role: "senco_admin" });
  return two;
};

const show = (props: Partial<Parameters<typeof LearningSupportLine>[0]> = {}) => {
  const onChange = vi.fn();
  render(
    <LearningSupportLine
      person={GRACE}
      holders={nobody}
      you={false}
      me="u-folake"
      canGive
      canRemove
      onChange={onChange}
      {...props}
    />,
  );
  return onChange;
};

beforeEach(() => {
  grant.mockReset();
  remove.mockReset();
  handOver.mockReset();
});

describe("the permission line", () => {
  it("is a toggle, on, with who granted it and when", () => {
    show({ holders: held() });
    expect(screen.getByRole("switch", { name: /Learning Support/ })).toHaveAttribute("aria-checked", "true");
    expect(screen.getByText("Granted by Folake Adebayo · 12 October")).toBeInTheDocument();
  });

  it("keeps the date when the granter has no name, and names nobody", () => {
    show({ holders: held({ grantedByName: null, grantedBy: "u-gone" }) });
    expect(screen.getByText("Granted 12 October")).toBeInTheDocument();
  });

  it("names the year only when it isn't this one", () => {
    show({ holders: held({ grantedAt: "2025-10-12T09:00:00Z" }) });
    expect(screen.getByText("Granted by Folake Adebayo · 12 October 2025")).toBeInTheDocument();
  });

  it("is a toggle, off, when they don't hold it", () => {
    show();
    expect(screen.getByRole("switch", { name: /Learning Support/ })).toHaveAttribute("aria-checked", "false");
    expect(screen.queryByText(/Granted/)).toBeNull();
  });
});

describe("toggling it", () => {
  it("grants at once - no confirm step - and shows the server's list", async () => {
    const after = held();
    grant.mockResolvedValue(after);
    const onChange = show();
    fireEvent.click(screen.getByRole("switch"));
    await waitFor(() => expect(onChange).toHaveBeenCalledWith(after));
    expect(grant).toHaveBeenCalledWith("u-grace");
  });

  it("removes at once while another administrator holds it", async () => {
    remove.mockResolvedValue(nobody);
    const onChange = show({ holders: withAda() });
    fireEvent.click(screen.getByRole("switch"));
    await waitFor(() => expect(onChange).toHaveBeenCalledWith(nobody));
    expect(remove).toHaveBeenCalledWith("u-grace");
  });

  it("can't be switched where it can't be given", () => {
    show({ canGive: false });
    expect(screen.getByRole("switch")).toBeDisabled();
  });
});

describe("the school's last holder", () => {
  it("is refused with D03b's calm dialog, which names them and closes", async () => {
    remove.mockRejectedValue(
      new ApiError(409, "Conflict", {
        detail: { code: "last_learning_support_holder", message: "Grant Learning Support to another person before removing the final holder." },
      }),
    );
    // The race frame 8 is kept for (L107): the console saw another holder.
    const onChange = show({ holders: withAda() });
    fireEvent.click(screen.getByRole("switch"));

    const dialog = await screen.findByRole("dialog", { name: "Someone needs to hold Learning Support" });
    expect(dialog).toHaveTextContent(
      "Grace Eze is the only person in your school with Learning Support right now. Give it to someone else first, then you can remove it here.",
    );
    expect(onChange).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Close" }));
    expect(screen.queryByRole("dialog")).toBeNull();
    // Still held: nothing changed.
    expect(screen.getByRole("switch")).toHaveAttribute("aria-checked", "true");
  });

  it("closes on Escape too", async () => {
    remove.mockRejectedValue(new ApiError(409, "Conflict"));
    show({ holders: withAda() });
    fireEvent.click(screen.getByRole("switch"));
    await screen.findByRole("dialog");
    // The dialog listens for Escape from the same effect that focuses Close.
    // On a loaded CI runner the dialog can be in the DOM before that effect
    // has run, so wait for the focus before pressing the key.
    await waitFor(() => expect(screen.getByRole("button", { name: "Close" })).toHaveFocus());
    fireEvent.keyDown(document, { key: "Escape" });
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("shows the server's own reason for any other refusal", async () => {
    remove.mockRejectedValue(
      new ApiError(403, "Forbidden", { detail: { code: "nope", message: "Only an administrator can do that." } }),
    );
    show({ holders: withAda() });
    fireEvent.click(screen.getByRole("switch"));
    expect(await screen.findByText("Only an administrator can do that.")).toBeInTheDocument();
    expect(screen.queryByRole("dialog")).toBeNull();
  });
});

describe("your own record", () => {
  it("says it's held, and offers nothing to press", () => {
    show({ you: true, holders: held() });
    expect(screen.queryByRole("switch")).toBeNull();
    expect(screen.queryByRole("button")).toBeNull();
    expect(screen.getByText("Held")).toBeInTheDocument();
    expect(
      screen.getByText("Another administrator manages this. You can't grant Learning Support to yourself."),
    ).toBeInTheDocument();
  });

  it("says it's not held, and who can grant it", () => {
    show({ you: true });
    expect(screen.queryByRole("switch")).toBeNull();
    expect(screen.getByText("Not held")).toBeInTheDocument();
    expect(screen.getByText("Another administrator can grant you Learning Support.")).toBeInTheDocument();
  });
});

describe("a self-grant the server refuses", () => {
  it("says who can give it, should one ever be attempted", async () => {
    grant.mockRejectedValue(
      new ApiError(403, "Forbidden", {
        detail: { code: "learning_support_self_grant_forbidden", message: "…" },
      }),
    );
    show();
    fireEvent.click(screen.getByRole("switch"));
    expect(
      await screen.findByText("Learning Support has to be given by another administrator."),
    ).toBeInTheDocument();
  });
});

/*
 * L86 (Lydia, 25 Nov): at least one ADMINISTRATOR holds Learning Support. With
 * teachers holding it too, the server would let the last admin go - so the
 * console refuses it first, in D03b's calm words for an administrator, and
 * sends nothing.
 */
describe("the school's only administrator holding it (L86)", () => {
  const TEACHER_HOLDS = {
    userId: "u-tunde",
    name: "Tunde Bello",
    role: "teacher",
    grantedAt: `${THIS_YEAR}-10-12T09:00:00Z`,
    grantedBy: "u-folake",
  };

  it("opens the hand-over before anything is sent, while a teacher holds it too", async () => {
    const both = held();
    both.holders.push(TEACHER_HOLDS);
    show({ holders: both });
    fireEvent.click(screen.getByRole("switch", { name: "Learning Support for Grace Eze" }));
    expect(
      await screen.findByRole("dialog", { name: "What should happen to Learning Support?" }),
    ).toBeInTheDocument();
    expect(remove).not.toHaveBeenCalled();
  });

  it("goes ahead when another administrator holds it", async () => {
    const two = held();
    two.holders.push({ ...TEACHER_HOLDS, userId: "u-ada", name: "Ada Obi", role: "senco_admin" });
    remove.mockResolvedValue({ holders: [two.holders[1]], viewerHoldsIt: true });
    show({ holders: two });
    fireEvent.click(screen.getByRole("switch", { name: "Learning Support for Grace Eze" }));
    await waitFor(() => expect(remove).toHaveBeenCalledWith("u-grace"));
    expect(screen.queryByText("An administrator needs to hold Learning Support")).toBeNull();
  });
});

/*
 * L107 (Lydia, 1 Dec): D03b frame 7 only. Turning it off for the school's only
 * administrator holder opens the hand-over: a "Give it to {name}" row for each
 * administrator who can take it (no separate picker), "Leave it with {name}",
 * and "Remove it without giving it to anyone", which can't be taken and says
 * why. A Confirm, so a mis-tap can't hand it over. ONE call since S41 (live
 * b9142de): the grant with replaceUserId, atomic - so there is no half-done
 * state, and a 409 last_admin_learning_support_holder is frame 8.
 */
describe("handing it over (L107)", () => {
  const ADA = { userId: "u-ada", name: "Ada Obi" };
  const TUNDE = { userId: "u-tunde", name: "Tunde Bello" };
  const open = (candidates = [ADA, TUNDE]) => {
    const onChange = show({ holders: held(), candidates });
    fireEvent.click(screen.getByRole("switch", { name: "Learning Support for Grace Eze" }));
    return onChange;
  };

  it("offers each administrator, leaving it, and a removal that can't be taken - in the frame's words", async () => {
    open();
    const dialog = await screen.findByRole("dialog", { name: "What should happen to Learning Support?" });
    expect(dialog).toHaveTextContent(
      "Grace Eze is the only administrator in your school who holds Learning Support. Someone has to hold it, so decide where it goes before you remove it here.",
    );
    expect(screen.getByRole("radio", { name: "Give it to Ada Obi" })).toBeInTheDocument();
    expect(screen.getByRole("radio", { name: "Give it to Tunde Bello" })).toBeInTheDocument();
    expect(screen.getByRole("radio", { name: "Leave it with Grace Eze" })).toBeInTheDocument();
    expect(dialog).toHaveTextContent("Remove it without giving it to anyone");
    expect(dialog).toHaveTextContent(
      "Safeguarding entries go to whoever holds Learning Support, so your school cannot be left without a holder. Give it to another administrator first, then you can remove it here.",
    );
    expect(screen.getByRole("button", { name: "Confirm" })).toBeDisabled();
    expect(grant).not.toHaveBeenCalled();
    expect(remove).not.toHaveBeenCalled();
  });

  it("gives it over on Confirm, in one call from Grace to Ada", async () => {
    const after: LearningSupportHolders = { holders: [withAda().holders[1]], viewerHoldsIt: false };
    handOver.mockResolvedValue(after);
    const onChange = open();
    fireEvent.click(await screen.findByRole("radio", { name: "Give it to Ada Obi" }));
    expect(handOver).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Confirm" }));
    await waitFor(() => expect(onChange).toHaveBeenCalledWith(after));
    expect(handOver).toHaveBeenCalledTimes(1);
    expect(handOver).toHaveBeenCalledWith("u-ada", "u-grace");
    expect(grant).not.toHaveBeenCalled();
    expect(remove).not.toHaveBeenCalled();
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("leaves it on Confirm, sending nothing", async () => {
    const onChange = open();
    fireEvent.click(await screen.findByRole("radio", { name: "Leave it with Grace Eze" }));
    fireEvent.click(screen.getByRole("button", { name: "Confirm" }));
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(handOver).not.toHaveBeenCalled();
    expect(grant).not.toHaveBeenCalled();
    expect(remove).not.toHaveBeenCalled();
    expect(onChange).not.toHaveBeenCalled();
  });

  it("says a failed hand-over changed nothing, and stays open to try again", async () => {
    handOver.mockRejectedValue(new Error("down"));
    const onChange = open();
    fireEvent.click(await screen.findByRole("radio", { name: "Give it to Ada Obi" }));
    fireEvent.click(screen.getByRole("button", { name: "Confirm" }));
    expect(
      await screen.findByText("That didn't go through, and nothing has changed. Try again in a moment."),
    ).toBeInTheDocument();
    expect(onChange).not.toHaveBeenCalled();
    expect(screen.getByRole("dialog", { name: "What should happen to Learning Support?" })).toBeInTheDocument();
    // No half-done state to describe any more (L126 withdrawn).
    expect(screen.queryByText(/still with Grace Eze too/)).toBeNull();
  });

  it("a 409 last_admin_learning_support_holder closes it for frame 8's calm refusal", async () => {
    handOver.mockRejectedValue(
      new ApiError(409, "Conflict", {
        detail: { code: "last_admin_learning_support_holder", message: "x" },
      }),
    );
    const onChange = open();
    fireEvent.click(await screen.findByRole("radio", { name: "Give it to Ada Obi" }));
    fireEvent.click(screen.getByRole("button", { name: "Confirm" }));
    await waitFor(() =>
      expect(screen.queryByRole("dialog", { name: "What should happen to Learning Support?" })).toBeNull(),
    );
    expect(await screen.findByText("Someone needs to hold Learning Support")).toBeInTheDocument();
    expect(onChange).not.toHaveBeenCalled();
  });

  it("with nobody to give it to, offers only leaving it", async () => {
    open([]);
    await screen.findByRole("dialog", { name: "What should happen to Learning Support?" });
    expect(screen.queryByRole("radio", { name: /^Give it to/ })).toBeNull();
    expect(screen.getByRole("radio", { name: "Leave it with Grace Eze" })).toBeInTheDocument();
  });

  it("closes on Escape, sending nothing", async () => {
    open();
    await screen.findByRole("dialog", { name: "What should happen to Learning Support?" });
    await waitFor(() => expect(screen.getByRole("radio", { name: "Give it to Ada Obi" })).toHaveFocus());
    fireEvent.keyDown(document, { key: "Escape" });
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(grant).not.toHaveBeenCalled();
  });
});

