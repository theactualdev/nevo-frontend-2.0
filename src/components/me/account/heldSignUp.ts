/**
 * WHAT SIGN-UP HOLDS UNTIL THE CODE IS IN (spec, section 4; plan, admin lane
 * 4-5): the address the code went to, and - for an under-18 - the guardian's
 * address, which is NEVER sent with `register`. It goes with
 * `POST /me/guardian-invite` once the code has made a session.
 *
 * This tab only (sessionStorage), and gone once used: it is someone else's
 * address, so it never outlives the sign-up that took it. A reload keeps it;
 * closing the tab or another device does not - then the waiting screen asks
 * for the guardian's address again (ME-C10, "nobody named").
 */
const KEY = "nevo.me.signUp";

export interface HeldSignUp {
  email: string;
  guardianContact?: string;
  /**
   * Sign-in sent them, for an email never proven, rather than sign-up: the
   * code screen's first line says why they are there (ME-C3, `doorLines`).
   */
  fromSignIn?: true;
}

export function holdSignUp(held: HeldSignUp): void {
  try {
    window.sessionStorage.setItem(KEY, JSON.stringify(held));
  } catch {
    // Private mode: the code screen asks for nothing it cannot find.
  }
}

export function heldSignUp(): HeldSignUp | null {
  try {
    const raw = window.sessionStorage.getItem(KEY);
    if (!raw) return null;
    const v = JSON.parse(raw) as Partial<HeldSignUp>;
    if (typeof v.email !== "string" || !v.email) return null;
    return {
      email: v.email,
      ...(typeof v.guardianContact === "string" && v.guardianContact
        ? { guardianContact: v.guardianContact }
        : {}),
      ...(v.fromSignIn === true ? { fromSignIn: true as const } : {}),
    };
  } catch {
    return null;
  }
}

export function clearHeldSignUp(): void {
  try {
    window.sessionStorage.removeItem(KEY);
  } catch {
    // Nothing was held.
  }
}
