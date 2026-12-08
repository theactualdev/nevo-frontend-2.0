"use client";

import { useEffect, useState } from "react";
import { POLL_MS } from "@/hooks/useStagedUpload";
import { isPreparingLesson, meLibraryApi, type MeLesson } from "@/lib/api/me/library";

/**
 * What the learner's own lesson list says: still being read, could not be
 * read, or what it answered, newest first as the server sends it.
 */
export type MeLibraryLessons =
  | { kind: "reading" }
  | { kind: "unread" }
  | { kind: "read"; lessons: MeLesson[] };

const READING: MeLibraryLessons = { kind: "reading" };

/**
 * THE LEARNER'S OWN LESSONS (`GET /lessons`), AS HOME AND THE LESSONS TAB BOTH
 * READ THEM: one read, in one place, so the two never disagree.
 *
 * READ AGAIN WHILE ANY IS BEING PREPARED (the Hub, check 66). A card says
 * Lydia's "Being prepared" (M10) until the list says otherwise, and her upload
 * line, "Still being prepared. You can leave this page.", lets the learner
 * wait on these screens instead. Read once, the card went on saying it of a
 * lesson that was ready - an untrue state (Lydia, 4 Nov). So while any lesson
 * is still being prepared, the list is read again on the upload's own interval
 * (`POLL_MS`, never a number of this hook's), and it stops when none is, or
 * when the page goes.
 *
 * A FAILED RE-READ IS NOT AN ANSWER. The last list stands and the next
 * interval asks again, as the upload's poll lets a blip pass. Only a first
 * read that fails is `unread`, the state the screens already draw for it.
 *
 * Off (`enabled` false, as on the school's route) it asks nothing and stays
 * `reading`: nothing is known.
 */
export function useMeLibraryLessons(enabled = true): MeLibraryLessons {
  const [state, setState] = useState<MeLibraryLessons>(READING);

  useEffect(() => {
    if (!enabled) return;
    let alive = true;
    let timer: ReturnType<typeof setTimeout> | undefined;
    // What the list last said, which decides whether to ask again.
    let last: MeLesson[] | null = null;

    const again = () => {
      if (last?.some(isPreparingLesson)) timer = setTimeout(read, POLL_MS);
    };
    function read() {
      meLibraryApi.lessons().then(
        (lessons) => {
          if (!alive) return;
          last = lessons;
          setState({ kind: "read", lessons });
          again();
        },
        () => {
          if (!alive) return;
          if (last === null) setState({ kind: "unread" });
          else again();
        },
      );
    }

    read();
    return () => {
      alive = false;
      clearTimeout(timer);
    };
  }, [enabled]);

  return enabled ? state : READING;
}
