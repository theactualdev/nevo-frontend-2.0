import type { Metadata } from "next";
import { MeCheckout } from "@/components/me/billing/MeCheckout";

// The frame's name, as Tiers' tab is: the heading carries the tier.
export const metadata: Metadata = {
  title: "Checkout - Nevo",
};

/**
 * /me/checkout?tier=monthly_12: 55 Checkout, inside the signed-in shell. The
 * link shape Tiers and Your plan draw. Next 16: `searchParams` is a Promise.
 */
export default async function MeCheckoutPage({
  searchParams,
}: {
  searchParams: Promise<{ tier?: string | string[] }>;
}) {
  const { tier } = await searchParams;
  const key = typeof tier === "string" ? tier : null;
  return <MeCheckout key={key ?? ""} tier={key} />;
}
