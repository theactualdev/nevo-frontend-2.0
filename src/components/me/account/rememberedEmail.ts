/**
 * THE ADDRESS SIGN-IN REMEMBERS, ON THIS DEVICE ONLY (frame 00): "remembering
 * the address is the learner's choice, so it is a control they can see and
 * reverse rather than something the product does quietly". Kept only when
 * "Remember my email" is ticked at a sign-in that worked; "Forget this email",
 * or signing in unticked, removes it. Never sent anywhere, and no name goes
 * with it - the frame rules out greeting anyone before they have signed in.
 */
const KEY = "nevo.me.rememberedEmail";

export function rememberedEmail(): string | null {
  try {
    return window.localStorage.getItem(KEY) || null;
  } catch {
    return null;
  }
}

export function rememberEmail(email: string): void {
  try {
    window.localStorage.setItem(KEY, email);
  } catch {
    // Private mode: nothing is remembered, and nothing claims it was.
  }
}

export function forgetEmail(): void {
  try {
    window.localStorage.removeItem(KEY);
  } catch {
    // Nothing was kept.
  }
}
