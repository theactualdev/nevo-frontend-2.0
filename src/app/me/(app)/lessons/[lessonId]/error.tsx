"use client";

// Route-level error boundary (Next.js file convention). Must be a Client
// Component. Next.js 16 renamed the reset prop to `unstable_retry`.
import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { LessonError } from "@/components/student/Lesson/LessonError";
import { reportClientError } from "@/lib/api/clientErrors";

/**
 * The school route's boundary, with /me's way back, reported as /me's: the
 * contract's `surface` takes "me" since ME-K20 (9 Dec).
 */
export default function MeLessonRouteError({
  error,
  unstable_retry,
}: {
  error: Error & { digest?: string };
  unstable_retry: () => void;
}) {
  const router = useRouter();

  useEffect(() => {
    console.error(error);
    reportClientError(error, "me");
  }, [error]);

  return (
    <LessonError
      onRetry={() => unstable_retry()}
      onGoBack={() => router.push("/me/lessons")}
    />
  );
}
