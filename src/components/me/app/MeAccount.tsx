"use client";

import { createContext, useContext } from "react";
import type { MeWhoAmI } from "@/lib/api/me/account";

/**
 * The account the signed-in gate was told about (`GET /auth/me`), for the
 * pages inside it: the learner's name, and where a guardian's consent stands.
 * The gate draws nothing until the server has answered, so a page inside it
 * never sees an account that is not there.
 */
const MeAccountContext = createContext<MeWhoAmI | null>(null);

export const MeAccountProvider = MeAccountContext.Provider;

/** The account the gate let in. Read only inside `MeGate`. */
export function useMeAccount(): MeWhoAmI {
  const account = useContext(MeAccountContext);
  if (!account) throw new Error("useMeAccount is read outside MeGate");
  return account;
}
