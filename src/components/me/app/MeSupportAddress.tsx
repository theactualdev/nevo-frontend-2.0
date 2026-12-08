import { ME_SUPPORT } from "@/lib/api/me/support";
import { cn } from "@/lib/utils";

/**
 * The address under a get-in-touch sentence on /me (`ME_SUPPORT`): the
 * address itself as a mailto link, as the parent screens draw
 * support@nevolearning.com, so a learner whose device opens no mail app can
 * still read it and write. Nothing while the switch is off, and then the
 * sentence above it is not drawn either. No hooks, so the doors that draw on
 * the server can use it.
 */
export function MeSupportAddress({ className }: { className?: string }) {
  if (!ME_SUPPORT) return null;
  return (
    <a
      href={ME_SUPPORT.href}
      className={cn(
        "cursor-pointer font-medium text-nevo-navy underline underline-offset-2",
        className,
      )}
    >
      {ME_SUPPORT.email}
    </a>
  );
}
