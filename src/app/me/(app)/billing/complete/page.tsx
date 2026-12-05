import type { Metadata } from "next";
import { MeCheckoutReturn } from "@/components/me/billing/MeCheckoutReturn";

// Checkout's own frame, so its tab reads the same as checkout's.
export const metadata: Metadata = {
  title: "Checkout - Nevo",
};

/**
 * /me/billing/complete: where Paystack sends a /me learner back
 * (`PAYSTACK_ME_CALLBACK_URL`), with `?reference=&trxref=` - the same value
 * twice. A fixed path. Next 16: `searchParams` is a Promise.
 */
export default async function MeBillingCompletePage({
  searchParams,
}: {
  searchParams: Promise<{ reference?: string | string[]; trxref?: string | string[] }>;
}) {
  const { reference, trxref } = await searchParams;
  const given = [reference, trxref].find((value) => typeof value === "string" && value);
  const key = typeof given === "string" ? given : null;
  return <MeCheckoutReturn key={key ?? ""} reference={key} />;
}
