import Link from "next/link";
import { Fragment } from "react";

/**
 * L114 (Lydia, 1 Dec): under OB-05's "What just happened", shown ONLY when the
 * server says something didn't go, naming who.
 *
 *  - Teachers: "Some invitations didn't send: {names}. You can send them again
 *    from Invitations." - with the route there.
 *  - Consent requests: "Some consent requests didn't send: {names}." The
 *    server names the CHILD whose parent wasn't asked (S53's `userId` is the
 *    student, `name` the child's, backend onboarding.py), so each name is a
 *    link to that child's record - where "Send a gentle reminder" sends the
 *    request again (S61, 1 Dec). No new words: the line is Lydia's, the names
 *    are the server's.
 *
 * WIRED (S53, live b9142de): OB-05 passes the state's `deliveryFailures`,
 * split by `kind`.
 */
export function DeliveryWarnings({
  teacherNames,
  consentRequests,
  className,
}: {
  /** Teachers whose invitation didn't send, as the server names them. */
  teacherNames: readonly string[];
  /** Children whose parent's consent request didn't send, as the server names them. */
  consentRequests: readonly { studentId: string; name: string }[];
  className?: string;
}) {
  const teachers = teacherNames.map((n) => n.trim()).filter(Boolean);
  const children = consentRequests
    .map((c) => ({ ...c, name: c.name.trim() }))
    .filter((c) => c.name && c.studentId);
  if (teachers.length === 0 && children.length === 0) return null;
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
      {children.length > 0 ? (
        <p className="m-0 mt-1.5 text-[13.5px] leading-[1.55] text-nevo-near-black/72 first:mt-0">
          {"Some consent requests didn’t send: "}
          {linkedNames(children)}.
        </p>
      ) : null}
    </div>
  );
}

const LIST = new Intl.ListFormat("en-GB", { style: "long", type: "conjunction" });

/** "Ada, Bola and Chidi" - the list as a sentence says it. */
function names(list: readonly string[]): string {
  return LIST.format(list);
}

/** The same sentence, each name a link to that child's record. */
function linkedNames(list: readonly { studentId: string; name: string }[]) {
  let i = 0;
  return LIST.formatToParts(list.map((c) => c.name)).map((part, k) => {
    if (part.type !== "element") return <Fragment key={k}>{part.value}</Fragment>;
    const child = list[i++];
    return (
      <Link
        key={k}
        href={`/admin/students/${encodeURIComponent(child.studentId)}`}
        className="font-semibold text-nevo-navy hover:underline"
      >
        {child.name}
      </Link>
    );
  });
}
