import { LessonProvider } from "@/context/LessonContext";

/**
 * The lesson's own layout on /me: the player's lesson state, as on the school
 * route, and NO Ask Nevo. Its routes answer a /me account 403 until ME-K1
 * opens them, and a launcher that leads to a refusal is an untrue state.
 */
export default function MeLessonLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return <LessonProvider>{children}</LessonProvider>;
}
