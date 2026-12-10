/**
 * /me's tiers: their keys, what a learner calls them, and how a price reads.
 *
 * The keys are the server's (`src/nevo/me/tiers.py`): `free`, `monthly_12`,
 * `monthly_25`, "neutral identifiers". Since 0cc6e3a each tier on
 * `GET /me/tiers` also carries what a learner calls it (`name`, ME-K7),
 * whether it is the one the pricing is built to sell (`recommended`, ME-K15)
 * and how much of their history it shows (`history`, `historyDays`, ME-K29).
 * A screen that reads the tiers takes all three from there (`tierNameOf`,
 * `rollingDays`, `historyShownBy`).
 *
 * `tierName`'s table is left for the admin lane's Your plan and checkout,
 * until they take the name from the read they already make. The upload
 * refusal names its next tier from `GET /me/tiers` too: `upgradeTo` carries
 * a key and no name.
 *
 * A tier with no name has none, and a sentence that needs one is not drawn
 * (rule 5) - never a key printed at a learner.
 */

import { api } from "../client";
import type { MeTierKey } from "./billing";

/**
 * The keys this file has a learner's name for. A key as the server sends it is
 * billing.ts's `MeTierKey`, a string: the server owns the list, and a key not
 * named here is drawn as nothing.
 */
type NamedTierKey = "free" | "monthly_12" | "monthly_25";

/** How much of their history a tier shows a learner (`MeTierResponse.history`). */
export type TierHistory = "none" | "rolling" | "all";

/**
 * One tier in `GET /api/v1/me/tiers` (`MeTierResponse`). `name` and `history`
 * are always sent since 0cc6e3a; typed optional because a tier without them
 * is drawn as nothing, not guessed at.
 */
export interface MeTier {
  key: MeTierKey;
  /** What a learner calls it (ME-K7). */
  name?: string;
  lessonsPerMonth: number;
  /** Whole naira. Omitted for the tier with no price, the free one. */
  priceNaira?: number | null;
  currency?: "NGN";
  /** The tier the pricing is built to sell (ME-K15): its choice alone is navy. */
  recommended?: boolean;
  /** How much history it shows (ME-K29): `rolling` comes with `historyDays`. */
  history?: TierHistory;
  historyDays?: number | null;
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

/** The tier with this key, as the server sends it; null for none. */
export function tierOf(tiers: MeTiers | null | undefined, key: string | null | undefined): MeTier | null {
  if (!key) return null;
  return tiers?.tiers.find((tier) => tier.key === key) ?? null;
}

/** The price of the tier with this key, as the server sends it; null for none. */
export function priceOf(tiers: MeTiers | null | undefined, key: string | null | undefined) {
  return tierOf(tiers, key)?.priceNaira ?? null;
}

/** What the server calls this tier (ME-K7), or null where it sends no name. */
export function tierNameOf(tier: MeTier | null | undefined): string | null {
  return typeof tier?.name === "string" && tier.name.trim() ? tier.name.trim() : null;
}

/**
 * The days of history a rolling tier shows, as the server counts them
 * (ME-K29); null for a tier that shows none or all of it, or sends no whole
 * count.
 */
export function rollingDays(tier: MeTier | null | undefined): number | null {
  if (tier?.history !== "rolling") return null;
  const days = tier.historyDays;
  return typeof days === "number" && Number.isInteger(days) && days > 0 ? days : null;
}

/**
 * The name of the first tier, in the server's order, that shows a learner
 * their history - the one the free card says "shows it to you". Null where
 * none does, or that one has no name.
 */
export function historyShownBy(tiers: MeTiers | null | undefined): string | null {
  const tier = tiers?.tiers.find((t) => t.history === "rolling" || t.history === "all");
  return tierNameOf(tier);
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
