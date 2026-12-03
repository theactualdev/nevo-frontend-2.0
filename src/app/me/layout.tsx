import type { Metadata } from "next";

/**
 * /me: Nevo for one person, with no school, class or teacher.
 *
 * Never indexed before launch (plan, 2 Dec): team testing runs on an
 * unlisted, `noindex` /me, and the flag is lifted with the launch tasks in
 * wave 3. Every page under /me inherits this; none sets `robots` of its own.
 */
export const metadata: Metadata = {
  robots: { index: false, follow: false },
};

export default function MeLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return children;
}
