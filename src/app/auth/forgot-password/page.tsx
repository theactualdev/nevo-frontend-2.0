import type { Metadata } from "next";
import { Suspense } from "react";
import { TeacherPasswordReset } from "@/components/teacher/Auth/TeacherPasswordReset";
import { DOOR_HREF } from "@/lib/auth/consoleDoor";

export const metadata: Metadata = {
  title: "Reset your password - Nevo",
};

/**
 * The role-neutral reset route, and it was a nine-line placeholder.
 *
 * That matters more than it looks: the BACKEND composes the emailed reset link,
 * so this side cannot know which URL it points at. If it sends anyone here -
 * and this is the obvious address for a role-agnostic endpoint - the link
 * landed on "Placeholder - built per the UI/UX spec." The console-specific
 * routes (`/auth/teacher/reset`, `/auth/admin/reset`) are the ones we link to
 * ourselves; this one exists so an inbound link cannot land on nothing.
 *
 * SIGN-IN IS THE TEACHER DOOR. Nothing at this URL knows whether the person
 * is a teacher or an admin. It pointed at the landing page, read as carrying
 * both entrances, but its only sign-in is the admin door, so a teacher's
 * "Back to sign in" ended where they could not sign in (Olayinka, 11 Dec).
 * Most school accounts are teachers', and the teacher door hands an admin on
 * to the admin door in one tap.
 */
export default function ForgotPasswordPage() {
  return (
    <Suspense>
      <TeacherPasswordReset signInHref={DOOR_HREF.teacher} resetHref="/auth/forgot-password" />
    </Suspense>
  );
}
