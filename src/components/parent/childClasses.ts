import type { ParentChild } from "@/lib/api/parent";

/**
 * S12's class names for a child (GET /parents/me/children, live 3 Dec),
 * trimmed, or none. Its own module, not `parent.ts`: the parent screens'
 * tests replace that module wholesale, and this has to stay real under them.
 */
export function classesOf(child: Pick<ParentChild, "classNames">): string[] {
  return (child.classNames ?? []).map((n) => n.trim()).filter(Boolean);
}
