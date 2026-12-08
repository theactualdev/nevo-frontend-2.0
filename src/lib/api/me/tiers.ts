/**
 * /me's tiers: their keys, what a learner calls them, and how a price reads.
 *
 * The keys are the server's (`src/nevo/me/tiers.py` at e074d67): `free`,
 * `monthly_12`, `monthly_25`. The server calls them "neutral identifiers.
 * What a learner reads them as is Lydia's" - and her frames (54 to 57) read
 * them as Free, Standard and Full. ME-R3 asks her to confirm those names, and
 * ME-K7 asks Teslim to send a `name` on the tier itself; when that lands, the
 * name comes from the response and this table goes.
 *
 * A key this table does not know has no name, and a sentence that needs one
 * is not drawn (rule 5) - never a key printed at a learner.
 */

import { api } from "../client";
import type { MeTierKey } from "./billing";

/**
 * The keys this file has a learner's name for. A key as the server sends it is
 * billing.ts's `MeTierKey`, a string: the server owns the list, and a key not
 * named here is drawn as nothing.
 */
type NamedTierKey = "free" | "monthly_12" | "monthly_25";

/** One tier in `GET /api/v1/me/tiers` (`MeTierResponse`). */
export interface MeTier {
  key: MeTierKey;
  lessonsPerMonth: number;
  /** Whole naira. Omitted for the tier with no price, the free one. */
  priceNaira?: number | null;
  currency?: "NGN";
}

/** `GET /api/v1/me/tiers` (`MeTiersResponse`). */
export interface MeTiers {
  tiers: MeTier[];
  purchasable: boolean;
  /** What lies above the top tier: always `contact`. */
  aboveTopTier?: "contact";
}

export const meTiersApi = {
  /** The tiers, their allowances and their prices, as the server holds them. */
  tiers: () => api.get<MeTiers>("/api/v1/me/tiers"),
};

/**
 * The most lessons a month any tier allows, as the server sends them - named
 * here or not - or null when none is a whole number. "More than" this is what
 * Tiers' More card and the enquiry promise to talk about.
 */
export function topAllowance(tiers: MeTiers | null | undefined): number | null {
  const counts = (tiers?.tiers ?? [])
    .map((tier) => tier.lessonsPerMonth)
    .filter((n) => Number.isInteger(n) && n >= 0);
  return counts.length ? Math.max(...counts) : null;
}

/** The price of the tier with this key, as the server sends it; null for none. */
export function priceOf(tiers: MeTiers | null | undefined, key: string | null | undefined) {
  if (!key) return null;
  return tiers?.tiers.find((tier) => tier.key === key)?.priceNaira ?? null;
}

const TIER_NAMES: Record<NamedTierKey, string> = {
  free: "Free",
  monthly_12: "Standard",
  monthly_25: "Full",
};

export function tierName(key: string | null | undefined): string | null {
  if (!key || !Object.prototype.hasOwnProperty.call(TIER_NAMES, key)) return null;
  return TIER_NAMES[key as NamedTierKey];
}

/**
 * "₦2,499": a price exactly as the server sends it, in whole naira.
 *
 * NEVER ROUNDED. The server's own note: ₦2,499 is load-bearing, because from
 * ₦2,500 Paystack adds a flat ₦100 and the fee nearly quadruples (ruling C4).
 * A price that is not a whole number of naira is not one the server sends,
 * so it has no reading here.
 */
export function naira(price: number | null | undefined): string | null {
  if (typeof price !== "number" || !Number.isInteger(price) || price < 0) return null;
  return `₦${new Intl.NumberFormat("en-GB").format(price)}`;
}
