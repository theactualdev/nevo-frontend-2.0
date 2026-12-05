import type { Metadata } from "next";
import { ParentWithdraw } from "@/components/parent/ParentWithdraw";

/**
 * The withdraw link's page (L40 / T20): /parent/withdraw/{token}, the path
 * the consent email's link will carry once Teslim switches it on. Two
 * segments, so it never competes with /parent/[token].
 *
 * PUBLIC, like the consent link: a parent never signs in to use it.
 * Never indexed: the URL carries a token for one child's consent.
 */
export const metadata: Metadata = {
  title: "Your child's data - Nevo",
  robots: { index: false, follow: false },
};

// Next.js 16: `params` is a Promise and must be awaited.
export default async function ParentWithdrawPage({
  params,
}: {
  params: Promise<{ token: string }>;
}) {
  const { token } = await params;
  return <ParentWithdraw token={token} />;
}
