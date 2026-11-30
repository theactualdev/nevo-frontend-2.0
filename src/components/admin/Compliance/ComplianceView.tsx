"use client";

import { useCallback, useEffect, useState } from "react";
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
              <p className="mt-1.5 text-[15px] text-nevo-near-black/60">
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
            <p className="mt-2 max-w-[52ch] text-sm leading-[1.55] text-nevo-near-black/62">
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
              <p className="mt-2 max-w-[62ch] text-sm leading-[1.55] text-nevo-near-black/66">
                {audit.findings.length === 0 && audit.compliant
                  ? `Checked ${fmtDate(audit.generatedAt)}. Nothing of the kind this check looks for is held about your students.`
                  : `Checked ${fmtDate(audit.generatedAt)}.`}
              </p>
            </div>

            <h3 className="mt-8 text-[13.5px] font-semibold tracking-[0.04em] text-nevo-near-black/55 uppercase">
              Verifiable claims
            </h3>
            <div className={cn(CARD, "mt-3 overflow-hidden")}>
              {claims.map((c, i) => {
                const verified =
                  c.verification === "labels"
                    ? audit.diagnosticLabelsStored === 0
                      ? "Verified"
                      : "Needs review"
                    : c.verification === "product" || c.verification === "school"
                      ? c.state
                      : null;
                return (
                  <div
                    key={c.title}
                    className={cn(
                      "px-[22px] py-[18px]",
                      i < claims.length - 1 &&
                        "border-b border-nevo-near-black/7",
                    )}
                  >
                    <div className="flex flex-wrap items-center gap-3">
                      <span className="text-[15px] font-semibold text-nevo-near-black">
                        {c.title}
                      </span>
                      {verified ? (
                        <span className="rounded-full bg-nevo-navy/14 px-[11px] py-1 text-[12px] font-semibold text-nevo-navy">
                          {verified}
                        </span>
                      ) : (
                        <span className="rounded-full bg-nevo-violet/24 px-[11px] py-1 text-[12px] font-semibold text-nevo-navy">
                          Not verified here
                        </span>
                      )}
                    </div>
                    <p className="mt-2 max-w-[68ch] text-sm leading-[1.6] text-nevo-near-black/70">
                      {c.mechanism}
                    </p>
                    <p className="mt-2 text-[13px] text-nevo-near-black/50">
                      <span className="font-semibold">Evidence:</span>{" "}
                      {c.evidence}
                      {c.verification === "labels"
                        ? ` · Last checked: ${fmtDate(audit.generatedAt)}`
                        : ""}
                    </p>
                    {/* A row that cannot show a figure says WHY, in its own
                        words where it has them. "Sits outside the audit" was
                        true of all four rows when none could be measured; two
                        can now, and the remaining reasons differ. */}
                    {c.verification === "unverified" && (
                      <p className="mt-1.5 text-[13px] leading-[1.5] text-nevo-near-black/50 italic">
                        {c.note ??
                          "This figure isn’t reachable from here yet – the register it comes from sits outside the audit."}
                      </p>
                    )}
                  </div>
                );
              })}
            </div>

            <p className="mt-4 max-w-[68ch] text-[13px] leading-[1.6] text-nevo-near-black/55">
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
