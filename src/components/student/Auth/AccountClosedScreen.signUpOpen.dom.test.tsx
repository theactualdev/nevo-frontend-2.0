import { readFileSync } from "node:fs";
import { join } from "node:path";
import ts from "typescript";
import { describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import { ME_SIGN_UP } from "@/lib/api/me/doors";
import { AccountClosedScreen } from "./AccountClosedScreen";

/**
 * 28d ON /me THE DAY SIGN-UP OPENS. Its way out, "Create a new account", is
 * drawn by Admin's `ME_SIGN_UP_OPEN`, the switch that draws Welcome's and
 * Sign-in's "Create an account" too, so all three come on together, in the
 * change that ships sign-up and the code screen (Hub, 7 Dec). While the switch
 * is off, SystemScreens.me pins 28d to its heading and first line. Here it is
 * on.
 */
vi.mock("@/components/me/account/MeWelcome", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/components/me/account/MeWelcome")>()),
  ME_SIGN_UP_OPEN: true,
}));

describe("a /me account that is closed (28d), once sign-up is open", () => {
  it("offers a new account, straight under its first line", () => {
    render(<AccountClosedScreen route="me" />);

    const line = screen.getByText("This account is closed, so there's nothing more to do here.");
    const newAccount = screen.getByRole("link", { name: "Create a new account" });
    expect(newAccount).toHaveAttribute("href", ME_SIGN_UP);
    // The question is still held (item 31), so nothing is drawn between them,
    expect(line.nextElementSibling).toBe(newAccount);
    // and a new account is the only way on: there is none back in to this one.
    expect(screen.getAllByRole("link")).toEqual([newAccount]);
  });
});

describe("the switch 28d reads", () => {
  it("comes from a module that is not a client one, so the server reads its value", () => {
    // The /me sign-in door draws 28d on the server. Read there from a
    // "use client" module, ME_SIGN_UP_OPEN would be a client reference, which
    // is truthy: the way out would show while sign-up is still off.
    const path = join(process.cwd(), "src", "components", "me", "account", "MeWelcome.tsx");
    const file = ts.createSourceFile(path, readFileSync(path, "utf8"), ts.ScriptTarget.Latest);
    const directives: string[] = [];
    for (const statement of file.statements) {
      if (!ts.isExpressionStatement(statement) || !ts.isStringLiteral(statement.expression)) break;
      directives.push(statement.expression.text);
    }
    expect(directives).not.toContain("use client");
  });
});
