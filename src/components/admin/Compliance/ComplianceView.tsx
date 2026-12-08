"use client";

import { useCallback, useEffect, useState, type ReactNode } from "react";
import { useStillHere } from "@/hooks/useStillHere";
import { api } from "@/lib/api/client";
import {
  schoolIntelligenceApi,
  type ComplianceAudit,
} from "@/lib/api/schoolIntelligence";
import { cn } from "@/lib/utils";
import {
  consentCoverage,
  labelHero,
  ndpaClaims,
  type ClaimIcon,
  type ConsentInput,
} from "./ndpaClaims";
import { studentsApi } from "@/lib/api/students";
import { NoAccess, failureKind } from "../NoAccess";
import { BackLink } from "../BackLink";
import type { Back } from "../back";
import { ParentRequests } from "./ParentRequests";

/**
 * D22 NDPA compliance audit - the drill-down that turns the Overview's
 * compliance card into evidence a SENCo can stand behind in front of a parent
 * or a regulator.
 *
 * The hero is the whole point: not zero shown, zero STORED. Every other claim
 * on the page exists to protect that one - which is why it is now derived
 * from the count rather than asserted beside it. See `ndpaClaims.ts`: the
 * prose here used to say "Nevo has never assigned or recorded a diagnostic
 * category" directly beneath a live number that can come back non-zero.
 *
 * Claim states are honest about their own provenance - see `ndpaClaims.ts`.
 * "Zero diagnostic labels" is verified from live data; consent coverage and
 * records retention carry this school's own figures; data-flow transparency
 * describes architecture rather than a per-school measurement; and
 * Subprocessors needs data no endpoint returns, so it carries its mechanism
 * with no state chip. On a compliance screen, an invented figure is the worst
 * possible bug.
 *
 * The export is real: `GET /api/admin/compliance-audit/report.pdf`, read
 * through `api.blob` with the session's token and handed to the browser,
 * because a bare link would arrive unauthenticated.
 *
 * Export wording is placeholder pending counsel - the frame says so, and the
 * page repeats it rather than letting anyone assume otherwise.
 *
 * Under the claims, "Requests from parents" reads the rights log - see
 * `ParentRequests`.
 */

const CARD = "rounded-xl bg-nevo-cream-elevated shadow-[0_2px_8px_rgba(0,0,0,0.06)]";

type Phase = "loading" | "ready" | "failed" | "denied";
type Export = "idle" | "working" | "done" | "failed";

/** D22's `shieldBig`, as drawn: 42 px at both widths, in its tile. */
function ShieldGlyph() {
  return (
    <svg
      width="42"
      height="42"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.7"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden
    >
      <path d="M12 3l7 3v5c0 4.4-3 7.6-7 9-4-1.4-7-4.6-7-9V6z" />
      <path d="M9 12l2 2 4-4" />
    </svg>
  );
}

function fmtDate(iso: string): string {
  return new Date(iso).toLocaleString("en-GB", {
    day: "numeric",
    month: "long",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export function ComplianceView({ back = null }: { back?: Back | null } = {}) {
  const [phase, setPhase] = useState<Phase>("loading");
  const [audit, setAudit] = useState<ComplianceAudit | null>(null);
  const [exporting, setExporting] = useState<Export>("idle");
  /*
   * Two rows are MEASURED from this school rather than asserted about the
   * product, so they need two reads the audit does not carry. Both start
   * "unreadable" and both own their own failure: a roster that will not answer
   * must cost this page a figure, never the page. The audit is still the only
   * call that can set `phase`.
   */
  const [consent, setConsent] = useState<ConsentInput>("unreadable");
  const mounted = useStillHere(); // A read that answers after this has gone sets nothing (check 21).

  const load = useCallback(() => {
    schoolIntelligenceApi
      .complianceAudit()
      .then((a) => {
        if (!mounted.current) return;
        setAudit(a);
        setPhase("ready");
      })
      .catch((err: unknown) => {
        if (mounted.current) setPhase(failureKind(err));
      });

    studentsApi
      .list()
      .then((rows) => {
        if (mounted.current) setConsent(consentCoverage(rows));
      })
      .catch(() => {
        if (mounted.current) setConsent("unreadable");
      });
  }, [mounted]);

  useEffect(() => {
    load();
  }, [load]);

  const exportReport = () => {
    if (exporting === "working") return;
    setExporting("working");
    // The endpoint is behind auth, so a plain <a href> would arrive without a
    // token. Read it as a blob, then hand that to the browser.
    api
      .blob("/api/admin/compliance-audit/report.pdf")
      .then((blob) => {
        const url = URL.createObjectURL(blob);
        const a = document.createElement("a");
        a.href = url;
        a.download = "nevo-ndpa-compliance-audit.pdf";
        document.body.appendChild(a);
        a.click();
        a.remove();
        URL.revokeObjectURL(url);
        setExporting("done");
        setTimeout(() => setExporting("idle"), 2600);
      })
      .catch(() => setExporting("failed"));
  };

  const labels = audit?.diagnosticLabelsStored ?? 0;
  const hero = labelHero(labels, "audit");
  const claims = ndpaClaims({ labels, consent });

  return (
    <div className="mx-auto w-full max-w-[1040px] px-[38px] py-[34px] xl:px-[52px] xl:py-11">
      <div className="mx-auto max-w-[820px]">
        <BackLink back={back} fallback={{ href: "/admin/dashboard", label: "School Overview" }} />

        <div className="mt-3 flex flex-wrap items-start justify-between gap-4">
          <div className="min-w-0">
            <h2 className="text-[23px] font-semibold tracking-[-0.015em] text-nevo-near-black xl:text-[26px]">
              NDPA 2023 compliance audit
            </h2>
            {audit && (
              <p className="mt-1.5 text-[15px] text-nevo-near-black/68">
                {`${audit.schoolName} · last full check ${fmtDate(audit.generatedAt)}`}
              </p>
            )}
          </div>
          {/*
            * THE EXPORT IS BACK (12 Oct). It was held because the screen may
            * show only a category and a status - never the flagged term, never
            * the recordId - and the PDF is composed by the backend, whose 200
            * is an empty schema. The hold was to last until backend confirmed
            * in writing what the PDF contains, and it has: "Compliance PDFs
            * never contain finding terms or record ids" (handoff, 9 Oct).
            */}
          {phase === "ready" && (
            <button
              type="button"
              onClick={exportReport}
              disabled={exporting === "working"}
              className="h-[46px] shrink-0 cursor-pointer rounded-[10px] bg-nevo-navy px-5 text-sm font-semibold text-nevo-cream transition-[filter] hover:brightness-110 active:brightness-93 disabled:cursor-wait disabled:opacity-70"
            >
              {exporting === "working"
                ? "Preparing report…"
                : exporting === "done"
                  ? "Report downloaded"
                  : exporting === "failed"
                    ? "Try the export again"
                    : "Export report (PDF)"}
            </button>
          )}
        </div>

        {phase === "loading" && (
          <div className={cn(CARD, "mt-6 h-[260px] animate-pulse")} />
        )}

        {phase === "denied" && <NoAccess what="the compliance audit" />}
        {phase === "failed" && (
          <div className={cn(CARD, "mt-6 px-[26px] py-7")}>
            <h3 className="text-[17px] font-semibold text-nevo-near-black">
              We couldn&rsquo;t load the compliance audit
            </h3>
            <p className="mt-2 max-w-[52ch] text-sm leading-[1.55] text-nevo-near-black/68">
              Nothing about your school&rsquo;s data has changed. Try again in a
              moment.
            </p>
            <button
              type="button"
              onClick={() => {
                setPhase("loading");
                load();
              }}
              className="mt-5 h-[46px] cursor-pointer rounded-[10px] bg-nevo-navy px-5 text-sm font-semibold text-nevo-cream transition-[filter] hover:brightness-110 active:brightness-93"
            >
              Try again
            </button>
          </div>
        )}

        {phase === "ready" && audit && (
          <>
            {hero.clear ? (
              /*
               * D22's HERO, AS DRAWN (Lydia, 16 Nov, SCRUM-347: "Admin BUILDS
               * the drawn two-column layouts"): a navy row, the shield tile
               * beside the figure. Desktop from 1280: tile 88, figure 52,
               * padding 30/32, gap 26. Tablet: tile 64, figure 40, 22/24, 18.
               *
               * ZERO ONLY. D22 draws nothing else, and a shield over a count
               * above zero would assure what the count denies - so a non-zero
               * count keeps the plain card below (raised to design).
               */
              <div
                data-hero="clear"
                className="mt-6 flex items-center gap-[18px] rounded-[16px] bg-nevo-navy px-6 py-[22px] xl:gap-[26px] xl:px-8 xl:py-[30px]"
              >
                <span className="flex size-16 flex-none items-center justify-center rounded-[16px] bg-nevo-cream/10 text-nevo-cream xl:size-[88px] xl:rounded-[20px]">
                  <ShieldGlyph />
                </span>
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-baseline gap-2.5 xl:gap-3.5">
                    <span className="text-[40px] leading-none font-bold tracking-[-0.02em] text-nevo-cream xl:text-[52px]">
                      {audit.diagnosticLabelsStored}
                    </span>
                    <span className="text-[16px] font-semibold text-nevo-cream xl:text-[20px]">
                      {hero.unit}
                    </span>
                  </div>
                  <p className="mt-2 max-w-[520px] text-[13px] leading-[1.55] text-nevo-cream/75 xl:mt-2.5 xl:text-[14.5px] xl:leading-[1.6]">
                    {hero.body}
                  </p>
                </div>
              </div>
            ) : (
              <div data-hero="found" className={cn(CARD, "mt-6 px-[26px] py-7")}>
                <div className="flex items-baseline gap-3">
                  <span className="text-[44px] leading-none font-semibold text-nevo-navy">
                    {audit.diagnosticLabelsStored}
                  </span>
                  <span className="text-[15px] font-semibold text-nevo-near-black">
                    {hero.unit}
                  </span>
                </div>
                <p className="mt-3 max-w-[64ch] text-sm leading-[1.65] text-nevo-near-black/70">
                  {hero.body}
                </p>
              </div>
            )}

            {/* Also when the server says the check did not pass. `compliant`
                was fetched and never read, so an audit the backend marked
                false rendered as a clean page whenever `findings` was empty.
                The spec documents no meaning for the flag, so this reports it
                as the server's own verdict and interprets nothing.
                Findings' CONTENTS stay off screen - see ComplianceFinding. */}
            {/*
              * ONE LINE, NOT A LIST. Design ruled on 14 Sep that the
              * diagnostic-label scan is an INTERNAL Zero-Tag enforcement tool
              * and not an admin-facing feature at all.
              *
              * The reasoning is worth keeping, because it reverses a whole
              * PR's worth of work and the reversal is right: once `term` and
              * `recordId` are stripped - and counsel required both - a finding
              * is a database locator. `student_profiles` / `notes` tells an
              * administrator nothing and gives them nothing to act on. A row
              * per finding was detail without meaning.
              *
              * So the school is told the two things it can use: when we last
              * checked, and whether it came back clean. Anything found is ours
              * to handle, not theirs to read.
              *
              * `compliant` and the finding COUNT both feed "clean", because
              * either can say otherwise and the spec documents no meaning for
              * the flag - so it is reported as the server's own verdict rather
              * than interpreted.
              */}
            <div className={cn(CARD, "mt-4 px-[26px] py-6")}>
              <h3 className="text-[16px] font-semibold text-nevo-near-black">
                {audit.findings.length === 0 && audit.compliant
                  ? "The last check came back clean"
                  : "The last check flagged something"}
              </h3>
              {/*
                * NO PROMISE WHEN IT FLAGS (30 Nov audit, admin-insight-077).
                * "We're looking into it, and we'll come to you…" was untrue:
                * nothing alerts anyone when a scan finds something (the
                * backend's compliance audit sends no notification). Undrawn,
                * so the flagged card says when it checked and nothing more.
                */}
              <p className="mt-2 max-w-[62ch] text-sm leading-[1.55] text-nevo-near-black/68">
                {audit.findings.length === 0 && audit.compliant
                  ? `Checked ${fmtDate(audit.generatedAt)}. Nothing of the kind this check looks for is held about your students.`
                  : `Checked ${fmtDate(audit.generatedAt)}.`}
              </p>
            </div>

            {/*
              * D22 DRAWS EACH CLAIM AS ITS OWN CARD (frames QA, 1 Dec): 12px
              * apart, a 42px icon tile first, the state chip at the right with
              * its dot, the mechanism, then Evidence and Last checked side by
              * side. It had been one card with dividers since 28 Aug. Every
              * claim's words are unchanged, the erasure row's included.
              */}
            <h3 className="mt-[30px] text-[11px] font-bold tracking-[0.14em] text-nevo-violet-text uppercase">
              Verifiable claims
            </h3>
            <div className="mt-3.5 flex flex-col gap-3">
              {claims.map((c) => {
                const verified =
                  c.verification === "labels"
                    ? audit.diagnosticLabelsStored === 0
                      ? "Verified"
                      : "Needs review"
                    : c.verification === "product" || c.verification === "school"
                      ? c.state
                      : null;
                return (
                  <div key={c.title} className={cn(CARD, "px-[22px] py-5")}>
                    <div className="flex items-start gap-4">
                      <ClaimIconTile icon={c.icon} />
                      <div className="min-w-0 flex-auto">
                        <div className="flex flex-wrap items-center justify-between gap-3.5">
                          <span className="text-[16px] font-semibold tracking-[-0.005em] text-nevo-near-black">
                            {c.title}
                          </span>
                          {/* D22's two chips: `settled` (navy) for a state the
                              page can stand behind, `glance` (violet) for one
                              it can't verify here. The glance chip is L160's
                              pair (Lydia, 8 Dec): Violet-Ink at full opacity
                              on Cream Panel, 4.60:1 - on the violet tint it
                              measured 4.28:1 against this card. */}
                          <span
                            className={cn(
                              "inline-flex items-center gap-[7px] rounded-full px-3 py-[5px] text-[11.5px] font-semibold whitespace-nowrap",
                              verified
                                ? "bg-nevo-navy/12 text-nevo-navy"
                                : "bg-nevo-cream-inset text-nevo-violet-text",
                            )}
                          >
                            <span aria-hidden className="size-1.5 flex-none rounded-full bg-current opacity-90" />
                            {verified ?? "Not verified here"}
                          </span>
                        </div>
                        <p className="mt-2 max-w-[68ch] text-[13.5px] leading-[1.6] text-pretty text-nevo-near-black/72">
                          {c.mechanism}
                        </p>
                        <div className="mt-3 flex flex-wrap gap-x-[18px] gap-y-1 text-[12px] text-nevo-near-black/68">
                          <span>
                            <strong className="font-semibold text-nevo-near-black/68">Evidence:</strong>{" "}
                            {c.evidence}
                          </span>
                          {/* Only the labels claim is checked by the audit,
                              so only it can say when. */}
                          {c.verification === "labels" ? (
                            <span>
                              <strong className="font-semibold text-nevo-near-black/68">Last checked:</strong>{" "}
                              {fmtDate(audit.generatedAt)}
                            </span>
                          ) : null}
                        </div>
                        {/* A row that cannot show a figure says WHY, in its own
                            words where it has them. "Sits outside the audit" was
                            true of all four rows when none could be measured; two
                            can now, and the remaining reasons differ. */}
                        {c.verification === "unverified" && (
                          <p className="mt-2 text-[12px] leading-[1.5] text-nevo-near-black/68 italic">
                            {c.note ??
                              "This figure isn’t reachable from here yet – the register it comes from sits outside the audit."}
                          </p>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>

            <p className="mt-4 max-w-[68ch] text-[13px] leading-[1.6] text-nevo-near-black/68">
              The exported report carries the same claims and evidence in a
              form you can print or hand to a parent. Wording in this version
              is placeholder, in the same structure as
              the DPA; final language is owned by counsel. Consent is summarised
              as coverage only &ndash; never per-child detail, which stays out
              of admin scope.
            </p>

            <ParentRequests />
          </>
        )}
      </div>
    </div>
  );
}

/**
 * D22's claim icons (`ic` in the frame), in its 42px navy-tint tile.
 */
function ClaimIconTile({ icon }: { icon: ClaimIcon }) {
  return (
    <span
      aria-hidden
      className="flex size-[42px] flex-none items-center justify-center rounded-xl bg-nevo-navy/10 text-nevo-navy"
    >
      <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
        {CLAIM_ICON_PATHS[icon]}
      </svg>
    </span>
  );
}

const CLAIM_ICON_PATHS: Record<ClaimIcon, ReactNode> = {
  label: (
    <>
      <path d="M20.6 13.4l-7.2 7.2a2 2 0 0 1-2.8 0l-7-7a2 2 0 0 1-.6-1.4V5a2 2 0 0 1 2-2h6.8a2 2 0 0 1 1.4.6l7.4 7.4a2 2 0 0 1 0 2.8z" />
      <circle cx="7.5" cy="7.5" r="1.3" />
      <path d="M4 4l16 16" opacity="0.9" />
    </>
  ),
  consent: (
    <>
      <path d="M9 11l2.5 2.5L16 8" />
      <path d="M12 3l7 3v5c0 4.4-3 7.6-7 9-4-1.4-7-4.6-7-9V6z" />
    </>
  ),
  flow: (
    <>
      <circle cx="5" cy="6" r="2.4" />
      <circle cx="19" cy="6" r="2.4" />
      <circle cx="12" cy="18" r="2.4" />
      <path d="M7 7l4 9M17 7l-4 9" />
    </>
  ),
  retention: (
    <>
      <rect x="3" y="4" width="18" height="4" rx="1.5" />
      <path d="M5 8v10a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8" />
      <path d="M10 12h4" />
    </>
  ),
  erasure: (
    <path d="M3 6h18M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2M6 6l1 14a2 2 0 0 0 2 2h6a2 2 0 0 0 2-2l1-14" />
  ),
  sub: (
    <>
      <rect x="3" y="5" width="18" height="14" rx="2" />
      <path d="M3 10h18M8 15h3" />
    </>
  ),
};
