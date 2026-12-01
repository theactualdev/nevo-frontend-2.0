import Link from "next/link";

/**
 * L114 (Lydia, 1 Dec): under OB-05's "What just happened", shown ONLY when the
 * server says something didn't go, naming who.
 *
 *  - Teachers: "Some invitations didn't send: {names}. You can send them again
 *    from Invitations." - with the route there.
 *  - Parents: "Some consent requests didn't send: {names}." - NO link: there
 *    is nowhere to send them again from yet (Teslim owes the resend route),
 *    and the line stops at naming who was missed.
 *
 * PRESENTATIONAL AND DARK (Hub, 1 Dec). Today's `deliveryWarnings` are
 * developer strings carrying ids, not names, and exist only on the activate
 * response - so nothing feeds this until S53's structured, stored warnings
 * land. Names in, lines out; no field names are guessed at here.
 */
export function DeliveryWarnings({
  teacherNames,
  parentNames,
  className,
}: {
  /** Teachers whose invitation didn't send, as the server names them. */
  teacherNames: readonly string[];
  /** Parents whose consent request didn't send, as the server names them. */
  parentNames: readonly string[];
  className?: string;
}) {
  const teachers = teacherNames.map((n) => n.trim()).filter(Boolean);
  const parents = parentNames.map((n) => n.trim()).filter(Boolean);
  if (teachers.length === 0 && parents.length === 0) return null;
  return (
    <div className={className}>
      {teachers.length > 0 ? (
        <p className="m-0 text-[13.5px] leading-[1.55] text-nevo-near-black/72">
          {`Some invitations didn’t send: ${names(teachers)}. You can send them again from `}
          <Link href="/admin/invitations" className="font-semibold text-nevo-navy hover:underline">
            Invitations
          </Link>
          .
        </p>
      ) : null}
      {parents.length > 0 ? (
        <p className="m-0 mt-1.5 text-[13.5px] leading-[1.55] text-nevo-near-black/72 first:mt-0">
          {`Some consent requests didn’t send: ${names(parents)}.`}
        </p>
      ) : null}
    </div>
  );
}

/** "Ada, Bola and Chidi" - the list as a sentence says it. */
function names(list: readonly string[]): string {
  return new Intl.ListFormat("en-GB", { style: "long", type: "conjunction" }).format(list);
}
