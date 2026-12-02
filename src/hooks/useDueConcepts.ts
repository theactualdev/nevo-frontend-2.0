"use client";

import { useEffect, useState } from "react";
import { studentsApi, type DueConcept } from "@/lib/api/students";

/**
 * EVERY CONCEPT DUE FOR A RETURN (S51, `GET /api/v1/students/me/due-concepts`),
 * soonest first, across every subject, under the same rules as `nextWork`.
 * Home reads it only to know whether one review is due or several - see
 * `ReviewsReadyCard`. Nothing here counts, orders or picks among them.
 *
 * `null` while it is being read (or not asked); a read that fails is
 * `failed`, and Home then shows the one review `nextWork` names, as before.
 */
export function useDueConcepts(enabled: boolean): {
  concepts: DueConcept[] | null;
  failed: boolean;
} {
  const [state, setState] = useState<{
    concepts: DueConcept[] | null;
    failed: boolean;
  }>({ concepts: null, failed: false });

  useEffect(() => {
    if (!enabled) return;
    let alive = true;
    studentsApi.dueConcepts().then(
      (res) => {
        if (alive) setState({ concepts: res?.concepts ?? [], failed: false });
      },
      () => {
        if (alive) setState({ concepts: null, failed: true });
      },
    );
    return () => {
      alive = false;
    };
  }, [enabled]);

  return enabled ? state : { concepts: null, failed: false };
}

/**
 * The one subject every due concept belongs to, where there are two or more
 * and they share it - the 23b page "See what's ready" opens. Null for one
 * concept, for concepts across subjects (where it would open is not drawn:
 * L112 e), or for any without a subject.
 */
export function sharedSubject(concepts: readonly DueConcept[] | null): string | null {
  if (!concepts || concepts.length < 2) return null;
  const first = concepts[0].subject?.trim();
  if (!first) return null;
  return concepts.every((c) => c.subject?.trim() === first) ? first : null;
}
