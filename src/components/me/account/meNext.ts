import { meReturnPathOf } from "@/lib/api/me/doors";

/**
 * Where /me's sign-in may send someone afterwards, or undefined for Home.
 *
 * The route guard sends a signed-out visitor of a /me page to sign-in with
 * `?next=` - a renewal email's "Buy another month" lands on /me/tiers
 * (`me/reminders.py`, e074d67), and Paystack's return on
 * /me/billing/complete?reference=... - and an ended session's door carries
 * the page the learner was on the same way. All of them take `meReturnPathOf`'s
 * rule: a same-site /me page as a plain path with at most a plain query, never
 * a door (for nobody signed in) and never onboarding (the gate sends whoever
 * needs it there itself, with the way back).
 */
export function meNext(raw: string | string[] | undefined): string | undefined {
  return meReturnPathOf(Array.isArray(raw) ? raw[0] : raw) ?? undefined;
}
