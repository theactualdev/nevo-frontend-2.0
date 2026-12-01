import { consentsApi } from "@/lib/api/consents";

/** The route's own largest page. */
const PAGE = 100;
/** Far past any school's requests; past it, the count is unknown, not short. */
const MAX_PAGES = 20;

/**
 * THE OVERVIEW'S "N findings to review", re-scoped to requests from parents
 * (Lydia, 25 Nov, L51). It counted the internal audit scan's findings, which
 * are ruled off-screen, while Compliance lists only parents' requests - so
 * the two could disagree. Now both are the rights log: the requests no one has
 * resolved yet (`resolvedAt` unset, as Compliance's list marks Pending).
 *
 * THE SERVER'S OWN COUNT (S26, backend b29c070): the log answers
 * `countsByStatus`, so the first read gives the number - "open", where a
 * state with none is absent rather than 0. An older server sends no counts,
 * and then its pages are read and the open ones counted, a count of the
 * server's own rows as the roster's tallies are. Any failure, or more pages
 * than any school has, is NULL: unknown, and the tile then says nothing
 * about requests at all.
 */
export async function openParentRequests(): Promise<number | null> {
  let open = 0;
  for (let page = 0; page < MAX_PAGES; page++) {
    let log;
    try {
      log = await consentsApi.rightsLog({ limit: PAGE, offset: page * PAGE });
    } catch {
      return null;
    }
    if (page === 0 && log.countsByStatus) return log.countsByStatus.open ?? 0;
    open += log.entries.filter((e) => !e.resolvedAt).length;
    if (log.entries.length === 0 || (page + 1) * PAGE >= log.total) return open;
  }
  return null;
}
