"use client";

// Route-level error boundary (Next.js file convention). Must be a Client
// Component. Next.js 16 renamed the reset prop to `unstable_retry`.
import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { LessonError } from "@/components/student/Lesson/LessonError";
import { reportClientError } from "@/lib/api/clientErrors";

/**
 * The school route's boundary, with /me's way back. Reported as the
 * student console's: the contract's surfaces name no /me, and the report
 * carries the path, which does.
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
    reportClientError(error, "student");
  }, [error]);

  return (
    <LessonError
      onRetry={() => unstable_retry()}
      onGoBack={() => router.push("/me/lessons")}
    />
  );
}
