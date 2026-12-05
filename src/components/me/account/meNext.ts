import { safeNextPath } from "@/lib/auth/nextPath";

/**
 * Where /me's sign-in may send someone afterwards: only a /me page. The guard
 * sends a signed-out /me visitor to sign-in with `?next=` (a renewal email's
 * /me/tiers, say), and nothing else belongs to a /me session.
 *
 * Untrusted, as every `next` is (`safeNextPath`), and checked on the path the
 * browser would actually open: `/me/../student` is /student.
 */
export function meNext(raw: string | string[] | undefined): string | undefined {
  const path = safeNextPath(Array.isArray(raw) ? raw[0] : raw);
  if (!path) return undefined;
  let url: URL;
  try {
    url = new URL(path, "https://nevo.invalid");
  } catch {
    return undefined;
  }
  if (url.origin !== "https://nevo.invalid") return undefined;
  const { pathname } = url;
  if (pathname !== "/me" && !pathname.startsWith("/me/")) return undefined;
  return pathname + url.search + url.hash;
}
