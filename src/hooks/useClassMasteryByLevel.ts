"use client";

import { useCallback } from "react";
import { classesApi } from "@/lib/api/classes";
import type { ConceptLevels } from "@/lib/api/students";
import { useLiveQuery } from "./useLiveQuery";

/**
 * C09's class read by level (S60). Asked only when `enabled` - the screen's
 * switch, off until a real class has data (L98) - so a held build makes no
 * request at all. Null until it answers, and null on a failure: the bars stay.
 */
export function useClassMasteryByLevel(classId: string, enabled: boolean): ConceptLevels[] | null {
  const run = useCallback(
    () => (enabled ? classesApi.masteryByLevel(classId) : Promise.resolve(null)),
    [classId, enabled],
  );
  const { data } = useLiveQuery(run, [classId, enabled]);
  return data?.concepts ?? null;
}
