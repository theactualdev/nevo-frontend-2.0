/**
 * WHERE A /me LEARNER REACHES US: support@nevolearning.com, signed in or out
 * (Lydia, 8 Dec, her rulings §21; M30, M31).
 *
 * Five places tell a /me learner to get in touch:
 *  - frame 28, signed in elsewhere: "If that wasn't you, get in touch with us.";
 *  - 28b, the pause, on its card and on the screen it settles into: "If you
 *    have questions, get in touch with us.";
 *  - 28d, Account Closed: "If you want this account back, get in touch and we
 *    will look into it.";
 *  - upload's could-not-prepare sentence, whose last clause asks the learner
 *    to send it to us (M10, the Teacher lane's);
 *  - the player's self-harm message, the server's sentence, which ends the
 *    same way (M27, the Student lane's).
 *
 * THE ONE SWITCH. Her ruling holds only while somebody reads that inbox from
 * the day /me opens: a product that says get in touch and then does not
 * answer is worse than one that says nothing. So all five are drawn by this,
 * and off, all five come out in one change, each place drawing nothing for
 * its sentence or clause. On, each draws its sentence as worded, then the
 * address itself (`MeSupportAddress`). Plain, so the doors that draw 28 and
 * 28d on the server read its value.
 */
export const ME_SUPPORT_EMAIL = "support@nevolearning.com";

/**
 * Whether that inbox is read. Off until Lydia confirms it (her §29, open on
 * 8 Dec), which keeps today's held state.
 */
const ME_SUPPORT_READ = false;

export interface MeSupport {
  /** The address, as the learner reads it. */
  email: string;
  /** A mailto for it. */
  href: string;
}

/** Where a /me learner reaches us, or null: none of the five is drawn. */
export const ME_SUPPORT: MeSupport | null = ME_SUPPORT_READ
  ? { email: ME_SUPPORT_EMAIL, href: `mailto:${ME_SUPPORT_EMAIL}` }
  : null;
