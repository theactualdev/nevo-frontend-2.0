import type { Metadata } from "next";
import { ConsoleSessionExpired } from "@/components/shared/ConsoleSessionExpired";
import { sessionEndReason, sessionEndTitle } from "@/lib/auth/sessionEndReason";

/**
 * The title follows the reason (tc-020): a closed account's tab says so. Next
 * 16 hands `generateMetadata` the same `searchParams` Promise as the page.
 */
export async function generateMetadata({
  searchParams,
}: {
  searchParams: Promise<{ reason?: string | string[] }>;
}): Promise<Metadata> {
  const { reason } = await searchParams;
  return { title: sessionEndTitle(sessionEndReason(typeof reason === "string" ? reason : undefined)) };
}

/** The teacher console's timeout landing; the door behind it is the teacher's. */
export default async function TeacherSessionExpiredPage({
  searchParams,
}: {
  searchParams: Promise<{ reason?: string; next?: string }>;
}) {
  // `client.ts` puts the backend's own code here on its way out. Anything
  // unrecognised resolves to the ordinary screen, so a hand-typed or stale
  // value can only under-claim. Next.js 16: `searchParams` is a Promise.
  const { reason, next } = await searchParams;
  // Where they were, handed on to the door so signing back in returns them
  // there (T217). A console route only - the door applies the same rule.
  const back = next?.startsWith("/teacher/")
    ? `/auth/teacher?next=${encodeURIComponent(next)}`
    : "/auth/teacher";
  return (
    <ConsoleSessionExpired
      signInHref={back}
      reason={sessionEndReason(reason)}
    />
  );
}
