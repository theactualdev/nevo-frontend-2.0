"use client";

import { useCallback, useEffect, useState } from "react";
import {
  readAcademic,
  readContact,
  schoolApi,
  termStartDates,
  type AcademicConfig,
  type School,
  type SchoolTerm,
} from "@/lib/api/school";
import {
  YEAR_GROUPS,
  defaultYearGroupLabel,
  setYearGroupLabels,
} from "@/lib/constants/yearGroups";
import { ApiError, apiErrorCode, apiErrorMessage } from "@/lib/api/client";
import { classesApi } from "@/lib/api/classes";
import { SENIOR_ADMIN_REQUIRED, type AdminAccessLevel } from "@/lib/api/permissions";
import { cn } from "@/lib/utils";
import { timeAgo } from "@/lib/relativeTime";
import { useStillHere } from "@/hooks/useStillHere";
import { CARD, PRIMARY_BTN } from "../Roster/primitives";
import {
  nowIndex,
  termHasEnded,
  termIssues,
  TERM_STARTS_STORED,
  termStartDatesFrom,
  unresolvedLine,
  yearLabel,
} from "./academicCalendar";
import {
  PRESETS,
  labelsForPreset,
  presetFor,
  type PresetId,
} from "./taxonomy";
import {
  NotBuiltNote,
  S_FIELD,
  S_LABEL,
  SaveRow,
  SettingsSection,
} from "./SettingsView";

/**
 * D12 General, and D12b calendar and taxonomy.
 *
 * NO DATA RETENTION SECTION (Lydia, 4 Nov). It offered "contract", "+3
 * years" and "+7 years" and promised a deactivated child's records stay that
 * long, then go - but the server purges on its own clock whatever is chosen
 * (the 2 Nov audit), so the choice stored a value nothing read. "Either the
 * setting does what it says or it does not exist." It comes back, with words
 * that are true, once Teslim says what the server does and someone decides
 * the right period.
 *
 * THE TAXONOMY EDITOR IS THE ONE THAT MATTERS MOST DOWNSTREAM. It writes
 * `academicConfig.yearGroupLabels`, which `lib/constants/yearGroups.ts` reads
 * through its single lookup - so renaming P1 to "Year 1" here changes every
 * class row, student record and report at once. The underlying enum never
 * changes, which is what keeps cross-school comparison meaningful, and the
 * screen says so.
 */

type Phase = "idle" | "saving" | "saved" | "failed";
type Load = "loading" | "ready" | "failed";



/** The server refusing a settings change to anyone but a senior admin. */
function seniorOnly(err: unknown): boolean {
  return err instanceof ApiError && apiErrorCode(err.detail) === SENIOR_ADMIN_REQUIRED;
}

export function SchoolSettings({
  accessLevel = null,
}: {
  /**
   * SENIOR-ONLY SINCE 13 OCT. Every save on this page is `PATCH /school`,
   * which answers 403 `senior_admin_required` to a standard admin. Known up
   * front from `permissions/me`; null when it isn't, and then the refusal
   * itself says so.
   */
  accessLevel?: AdminAccessLevel | null;
} = {}) {
  const [load, setLoad] = useState<Load>("loading");
  /** Bumped by "Try again" on a failed first read, to ask again. */
  const [attempt, setAttempt] = useState(0);
  /** A save the server refused for want of a senior admin. Nothing moved. */
  const [seniorRefused, setSeniorRefused] = useState(false);
  const readOnly = accessLevel === "standard" || seniorRefused;
  const [school, setSchool] = useState<School | null>(null);

  const [name, setName] = useState("");
  const [contactEmail, setContactEmail] = useState("");
  const [contactPhone, setContactPhone] = useState("");
  const [location, setLocation] = useState("");
  const [general, setGeneral] = useState<Phase>("idle");
  /** Which half of the General save failed, when the first half landed. */
  const [generalNote, setGeneralNote] = useState<string | null>(null);

  const [academic, setAcademic] = useState<AcademicConfig>({});
  const [calendar, setCalendar] = useState<Phase>("idle");
  /** The server's own 422 wording, when it gave one. See `SaveRow`. */
  const [calendarNote, setCalendarNote] = useState<string | null>(null);
  /** The term row waiting on its inline Remove confirm (SCRUM-99). */
  const [removingTerm, setRemovingTerm] = useState<string | null>(null);
  /** Today, taken once when the page opens - for the Now pill and past terms. */
  const [today] = useState(() => Date.now());

  const [labels, setLabels] = useState<Record<string, string>>({});
  /** A preset chosen over custom labels, waiting on the inline confirm. */
  const [pendingPreset, setPendingPreset] = useState<PresetId | null>(null);
  const [taxonomy, setTaxonomy] = useState<Phase>("idle");
  const mounted = useStillHere(); // A read that answers after this has gone sets nothing (check 21).

  /*
   * ONE HYDRATOR PER SECTION, AND A SAVE REFRESHES ONLY ITS OWN.
   *
   * Every save used to call one `hydrate()` that reset EVERY field on the page
   * from the server's answer - so a proprietor who edited the school's name,
   * then set the term dates and saved those first, watched the name snap back
   * and lost it without a word. Each section is a form of its own (SCRUM-99:
   * "Each section saves independently"), so each save now only re-reads the
   * fields it wrote. The server side was never at risk: `saveAcademic` and
   * `saveContact` merge into what is stored.
   */
  const hydrateGeneral = useCallback((s: School) => {
    const contact = readContact(s);
    setName(s.name);
    setContactEmail(contact.contactEmail ?? "");
    setContactPhone(contact.contactPhone ?? "");
    setLocation(contact.location ?? "");
  }, []);

  const hydrateCalendar = useCallback((s: School) => {
    setAcademic(readAcademic(s));
  }, []);

  /*
   * L75: the session Nevo works out when the school has set none - shown in
   * the field until an admin edits it. Its own read, and its own failure: an
   * unread default leaves the field as the school saved it.
   */
  const [sessionDefault, setSessionDefault] = useState<string | null>(null);
  useEffect(() => {
    classesApi
      .options()
      .then((v) => {
        if (mounted.current) setSessionDefault(v.defaultAcademicSession || null);
      })
      .catch(() => undefined);
  }, [mounted]);
  /** The session in the field: what the admin typed, the school's, or the default. */
  const sessionShown = academic.currentAcademicSession ?? sessionDefault ?? "";

  const hydrateTaxonomy = useCallback((s: School) => {
    const acad = readAcademic(s);
    setLabels(acad.yearGroupLabels ?? {});
    setYearGroupLabels(acad.yearGroupLabels);
  }, []);

  /** First load only: every section from the one read. */
  const hydrate = useCallback(
    (s: School) => {
      setSchool(s);
      hydrateGeneral(s);
      hydrateCalendar(s);
      hydrateTaxonomy(s);
      setLoad("ready");
    },
    [hydrateGeneral, hydrateCalendar, hydrateTaxonomy],
  );

  useEffect(() => {
    schoolApi
      .get()
      .then((s) => {
        if (mounted.current) hydrate(s);
      })
      .catch(() => {
        if (mounted.current) setLoad("failed");
      });
  }, [hydrate, attempt, mounted]);

  if (load === "loading") {
    return <div className={cn(CARD, "mt-5 h-[420px] animate-pulse")} />;
  }

  if (load === "failed" || !school) {
    return (
      <SettingsSection title="We couldn't load your settings">
        <p className="m-0 text-sm leading-[1.55] text-nevo-near-black/68">
          Nothing has changed - this is only about showing them to you. Try
          again in a moment.
        </p>
        {/* A "Try again" with nothing to press sent people to reload the
            page (the 2 Nov audit). It asks the read again, here. */}
        <button
          type="button"
          onClick={() => {
            setLoad("loading");
            setAttempt((n) => n + 1);
          }}
          className={cn(PRIMARY_BTN, "mt-4")}
        >
          Try again
        </button>
      </SettingsSection>
    );
  }


  const saveGeneral = () => {
    setGeneral("saving");
    setGeneralNote(null);
    /*
     * TWO WRITES, AND A FAILURE HAS TO SAY WHICH. The name goes first; if
     * the contact details then fail, the first half is already saved - so
     * "That didn't save. Nothing changed" would be false. (Retention rode
     * along with the name until it became its own section.)
     */
    let firstSaved = false;
    schoolApi
      .update({ name: name.trim() })
      .then(() => {
        firstSaved = true;
        return schoolApi.saveContact({
          contactEmail: contactEmail.trim(),
          contactPhone: contactPhone.trim(),
          location: location.trim(),
        });
      })
      .then((s) => {
        setSchool(s);
        hydrateGeneral(s);
        setGeneral("saved");
        setTimeout(() => setGeneral("idle"), 2200);
      })
      .catch((err: unknown) => {
        // A refusal is not a failure: no "try again", and it is said once,
        // above the sections, rather than under this Save.
        if (!firstSaved && seniorOnly(err)) {
          setSeniorRefused(true);
          setGeneral("idle");
          return;
        }
        setGeneralNote(
          firstSaved
            ? "The school's name was saved, but the contact details weren't. Try saving again."
            : null,
        );
        setGeneral("failed");
      });
  };

  const saveCalendar = () => {
    setCalendar("saving");
    setCalendarNote(null);
    schoolApi
      .saveAcademic({
        yearStart: academic.yearStart,
        yearEnd: academic.yearEnd,
        terms: academic.terms ?? [],
        /*
         * THE ONLY FIELD NEVO ACTUALLY READS, and this save never wrote it.
         *
         * `yearStart`, `yearEnd` and `terms` are all OURS - client inventions
         * kept in a blob the backend passes through untouched. The deployed
         * `AcademicConfig` types exactly one property, `termStartDates`, and
         * its own description says what happens without it: "fewer means Nevo
         * falls back to splitting the contract year evenly."
         *
         * So a school that carefully set three term dates here had told Nevo
         * nothing, and every "this half-term" figure in the product went on
         * dividing their year into equal thirds. Derived rather than typed
         * twice, so the two cannot disagree.
         */
        termStartDates: termStartDatesFrom(academic.terms ?? []),
        // L75: the session as shown - the school's, or the default it saw.
        ...(sessionShown.trim() ? { currentAcademicSession: sessionShown.trim() } : {}),
      })
      .then((s) => {
        setSchool(s);
        hydrateCalendar(s);
        setCalendar("saved");
        setTimeout(() => setCalendar("idle"), 2200);
      })
      .catch((err: unknown) => {
        if (seniorOnly(err)) {
          setSeniorRefused(true);
          setCalendar("idle");
          return;
        }
        /*
         * THE 422 HERE SAYS SOMETHING WORTH REPEATING. A fourth term start is
         * refused because billing issues one invoice per term start, and
         * backend rewrote the message on 22 Sep from Pydantic's stock "List
         * should have at most 3 items" to a sentence a school can act on.
         * Catching with `() => setCalendar("failed")` discarded it and showed
         * "that didn't save" - which is exactly the complaint we had raised
         * about the stock message, reproduced on our side.
         */
        setCalendarNote(
          err instanceof ApiError ? apiErrorMessage(err.detail) : null,
        );
        setCalendar("failed");
      });
  };

  const saveTaxonomy = () => {
    setTaxonomy("saving");
    schoolApi
      // The preset is derived from the labels, so what is stored can never
      // disagree with what is on screen.
      .saveAcademic({ yearGroupLabels: labels, taxonomyPreset: preset })
      .then((s) => {
        setSchool(s);
        hydrateTaxonomy(s);
        setTaxonomy("saved");
        setTimeout(() => setTaxonomy("idle"), 2200);
      })
      .catch((err: unknown) => {
        if (seniorOnly(err)) {
          setSeniorRefused(true);
          setTaxonomy("idle");
          return;
        }
        setTaxonomy("failed");
      });
  };

  const terms = academic.terms ?? [];
  const setTerms = (next: SchoolTerm[]) =>
    setAcademic((a) => ({ ...a, terms: next }));

  /*
   * SCRUM-99: "Save stays disabled while any row is unresolved, with a live
   * count beside it." There was no validation at all, on the record every
   * period figure in the product resolves through.
   */
  const issues = termIssues(terms);
  /*
   * L75: required once there is one to show (the school's or the default) -
   * "so nobody ships an unedited default" - and YYYY/YYYY with consecutive
   * years, as the server validates. With neither known, blank blocks nothing.
   */
  const sessionKnown = Boolean(readAcademic(school).currentAcademicSession ?? sessionDefault);
  const sessionOk = sessionShown.trim()
    ? isAcademicSession(sessionShown.trim())
    : !sessionKnown;
  // Displayed, never sent: the year's label, which row is now, which have ended.
  const nowAt = nowIndex(terms, today);
  const yearText = yearLabel(academic.yearStart, academic.yearEnd);
  const issueFor = (i: number) => issues.find((x) => x.index === i) ?? null;
  const unresolved = unresolvedLine(issues);

  /** Derived, never a stored claim - see `presetFor`. */
  const preset: PresetId = presetFor(labels);
  const applyPreset = (id: PresetId) => {
    setLabels(labelsForPreset(id));
    setPendingPreset(null);
  };
  /*
   * SCRUM-99: "Reset to a preset is available and confirms inline, since it
   * discards custom labels." Pressing a preset card - or "Back to Nigerian" -
   * replaced a school's own names in one click with no word. From a custom
   * set it now asks first, and names how many of their names would go.
   */
  const choosePreset = (id: PresetId) => {
    if (preset === "custom") setPendingPreset(id);
    else applyPreset(id);
  };
  const shown = (map: Record<string, string>, yg: (typeof YEAR_GROUPS)[number]) =>
    map[yg]?.trim() || defaultYearGroupLabel(yg);
  const replaced = pendingPreset
    ? YEAR_GROUPS.filter((yg) => shown(labels, yg) !== shown(labelsForPreset(pendingPreset), yg)).length
    : 0;
  const pendingName = PRESETS.find((p) => p.id === pendingPreset)?.name ?? "";

  /*
   * WHAT DIFFERS FROM WHAT IS SAVED, per section - D12.1's "You've changed
   * something here that isn't saved yet", by that section's Save. Compared
   * with the school record each save refreshes, so a save clears its own.
   */
  const savedContact = readContact(school);
  const generalDirty =
    name.trim() !== (school.name ?? "").trim() ||
    contactEmail.trim() !== (savedContact.contactEmail ?? "") ||
    contactPhone.trim() !== (savedContact.contactPhone ?? "") ||
    location.trim() !== (savedContact.location ?? "");
  const savedAcademic = readAcademic(school);
  const savedSession = savedAcademic.currentAcademicSession ?? sessionDefault ?? "";
  const calendarDirty =
    JSON.stringify([academic.yearStart ?? "", academic.yearEnd ?? "", academic.terms ?? [], sessionShown.trim()]) !==
    JSON.stringify([savedAcademic.yearStart ?? "", savedAcademic.yearEnd ?? "", savedAcademic.terms ?? [], savedSession]);
  const taxonomyDirty = YEAR_GROUPS.some(
    (yg) => shown(labels, yg) !== shown(savedAcademic.yearGroupLabels ?? {}, yg),
  );

  /*
   * "LAST SAVED", ONCE, AT THE TOP (backlog 68; T19). Lydia ruled it (L42,
   * 25 Nov): "One stamp at the top of School settings", not one a section. D12 and
   * SCRUM-99: "a 'Saved just now' line that otherwise reads 'Last saved 3 days
   * ago' ... the timestamp stays visible so an admin can tell whether their
   * last visit stuck". Each section's Save keeps its own "Saved" moment; this
   * is the standing line, and every save here refreshes it from the record
   * the server answers with.
   *
   * NOTHING WHEN THERE IS NO INSTANT. A null or unreadable `updatedAt` shows
   * no line - never "Last saved never", which would claim the school has
   * never been saved.
   */
  const lastSaved =
    school.updatedAt && !Number.isNaN(Date.parse(school.updatedAt))
      ? timeAgo(school.updatedAt)
      : null;

  return (
    <>
      {lastSaved ? (
        <p data-last-saved className="m-0 mt-2 text-[13px] text-nevo-near-black/68">
          {`Last saved ${lastSaved}`}
        </p>
      ) : null}
      {readOnly ? (
        <p
          id="settings-senior-only"
          role="status"
          className="m-0 mt-5 rounded-[10px] bg-nevo-violet/16 px-4 py-3 text-[13.5px] leading-[1.55] text-nevo-near-black/78"
        >
          Only a senior administrator can change your school&rsquo;s settings,
          so you can read them here but not change them. Your school&rsquo;s
          founding administrator, marked Founding in Admin Team, is one.
        </p>
      ) : null}
      {/* Every field and Save below goes quiet at once for a standard admin. */}
      <fieldset
        disabled={readOnly}
        aria-describedby={readOnly ? "settings-senior-only" : undefined}
        className="m-0 min-w-0 border-0 p-0"
      >
      {/* ------------------------------------------------------------ GENERAL */}
      <SettingsSection id="settings-general" title="General">
        <div className="flex flex-col gap-4">
          <div>
            <label htmlFor="set-name" className={S_LABEL}>
              School name
            </label>
            <input
              id="set-name"
              value={name}
              onChange={(e) => setName(e.target.value)}
              className={S_FIELD}
            />
          </div>
          <div className="flex gap-4 max-xl:flex-col">
            <div className="flex-1">
              <label htmlFor="set-email" className={S_LABEL}>
                Contact email
              </label>
              <input
                id="set-email"
                type="email"
                value={contactEmail}
                onChange={(e) => setContactEmail(e.target.value)}
                className={S_FIELD}
              />
            </div>
            <div className="flex-1">
              <label htmlFor="set-phone" className={S_LABEL}>
                Contact phone
              </label>
              <input
                id="set-phone"
                value={contactPhone}
                onChange={(e) => setContactPhone(e.target.value)}
                className={S_FIELD}
              />
            </div>
          </div>
          <div>
            <label htmlFor="set-location" className={S_LABEL}>
              Location
            </label>
            <input
              id="set-location"
              value={location}
              onChange={(e) => setLocation(e.target.value)}
              placeholder="Lagos, Nigeria"
              className={S_FIELD}
            />
          </div>
        </div>

        {/* General's own save - one per section (SCRUM-99). */}
        <SaveRow
          phase={general}
          onSave={saveGeneral}
          failureNote={generalNote}
          dirty={generalDirty}
        />
      </SettingsSection>

      {/* --------------------------------------------------- ACADEMIC YEAR */}
      <SettingsSection
        id="settings-academic-year"
        title="Academic year"
        note="Your terms decide what 'this half-term' means everywhere in Nevo."
      >
        {/* One row at every width: D12b's tablet frame keeps Year, Starts
            and Ends side by side (Year 120 there, 150 on desktop). */}
        <div className="flex gap-3 xl:gap-4">
          {/* D12.3's year label, read-only: made from the two dates beside
              it, so it can never disagree with them. Absent until both are
              there - never a label for a year that isn't set. */}
          {yearText ? (
            <div className="w-[120px] flex-none xl:w-[150px]">
              <label htmlFor="set-year" className={S_LABEL}>
                Year
              </label>
              <input
                id="set-year"
                readOnly
                tabIndex={-1}
                value={yearText}
                className={cn(S_FIELD, "bg-nevo-near-black/[0.04] font-semibold")}
              />
            </div>
          ) : null}
          <div className="min-w-0 flex-1">
            <label htmlFor="set-ystart" className={S_LABEL}>
              Year starts
            </label>
            <input
              id="set-ystart"
              type="date"
              value={academic.yearStart ?? ""}
              onChange={(e) =>
                setAcademic((a) => ({ ...a, yearStart: e.target.value }))
              }
              className={S_FIELD}
            />
          </div>
          <div className="min-w-0 flex-1">
            <label htmlFor="set-yend" className={S_LABEL}>
              Year ends
            </label>
            <input
              id="set-yend"
              type="date"
              value={academic.yearEnd ?? ""}
              onChange={(e) =>
                setAcademic((a) => ({ ...a, yearEnd: e.target.value }))
              }
              className={S_FIELD}
            />
          </div>
        </div>
        <p className="m-0 mt-2 text-[12.5px] text-nevo-near-black/68">
          The year label comes from these dates, so it can never disagree with
          them.
        </p>

        {/*
          * L75 (Lydia, 25 Nov; S19 live b9142de): the academic session new
          * classes default to. The server holds a default and the admin edits
          * it here; D05's name for it. No frame draws this field, so it
          * carries no line of its own (raised for Lydia's words).
          */}
        <div className="mt-5 max-w-[240px]">
          <label htmlFor="set-session" className={S_LABEL}>
            Academic session
          </label>
          <input
            id="set-session"
            value={sessionShown}
            onChange={(e) =>
              setAcademic((a) => ({ ...a, currentAcademicSession: e.target.value }))
            }
            placeholder="2026/2027"
            aria-invalid={!sessionOk || undefined}
            className={S_FIELD}
          />
        </div>

        <div className="mt-6">
          <p className={S_LABEL}>Terms</p>
          {/*
            * SCRUM-99's NOT SET UP line (backlog 69), in its words. True as
            * long as the SAVED record holds no term starts - the one field
            * Nevo reads - because the parent portal then dates its cards
            * "Since setup" (the server's `since_setup` window). Driven by the
            * saved record, not the draft: terms typed and not yet saved have
            * told Nevo nothing.
            *
            * BUILT WITHOUT "a prefilled suggestion for the Nigerian academic
            * year": nothing in the frames or the spec gives its dates, and
            * dates made up here would become a school's calendar on one
            * Save. Raised.
            */}
          {termStartDates(readAcademic(school)).length === 0 ? (
            <p data-terms-not-set className="m-0 mb-3 max-w-[60ch] text-[13.5px] leading-[1.55] text-nevo-navy">
              Until you set your terms, Nevo says &lsquo;since setup&rsquo; instead of naming a term.
            </p>
          ) : null}
          <div className="flex flex-col gap-3">
            {terms.map((t, i) => (
              <div
                key={t.id}
                data-term-row
                className={cn(
                  "rounded-[10px] border border-nevo-near-black/12 px-4 py-3.5",
                  // SCRUM-99's mid-term state: "past terms rendered at 0.6
                  // opacity but still editable".
                  termHasEnded(t, today) && "opacity-60",
                )}
              >
                <div className="flex items-center gap-3">
                  <input
                    value={t.name}
                    onChange={(e) =>
                      setTerms(
                        terms.map((x, j) =>
                          j === i ? { ...x, name: e.target.value } : x,
                        ),
                      )
                    }
                    aria-label={`Term ${i + 1} name`}
                    className={cn(S_FIELD, "flex-1")}
                  />
                  {/* SCRUM-99: "current one marked with a violet 'Now' pill". */}
                  {i === nowAt ? (
                    <span className="inline-flex flex-none items-center rounded-full bg-nevo-violet/24 px-[11px] py-1 text-[11.5px] font-semibold text-nevo-navy">
                      Now
                    </span>
                  ) : null}
                  {/* D12b offers Remove only while there's more than one. */}
                  {terms.length > 1 ? (
                    <button
                      type="button"
                      onClick={() => setRemovingTerm(removingTerm === t.id ? null : t.id)}
                      aria-expanded={removingTerm === t.id}
                      className="flex-none cursor-pointer text-[13px] font-semibold text-nevo-navy hover:opacity-75"
                    >
                      Remove
                    </button>
                  ) : null}
                </div>

                {/*
                  * SCRUM-99: "Removing one is inline-confirmed". The pattern
                  * is SCRUM-40's and SCRUM-98's: on the row, one line - what
                  * ends and what is kept - and two actions, no modal. It
                  * comes off the draft; nothing is stored until Save.
                  */}
                {removingTerm === t.id ? (
                  <div data-remove-term className="mt-3 rounded-[10px] bg-nevo-violet/[0.18] px-4 py-3">
                    <p className="m-0 text-[13.5px] leading-[1.5] text-nevo-navy">
                      {`${t.name.trim() || `Term ${i + 1}`} comes off your calendar when you save. The other terms stay as they are.`}
                    </p>
                    <div className="mt-3 flex gap-2.5">
                      <button
                        type="button"
                        onClick={() => {
                          setTerms(terms.filter((_, j) => j !== i));
                          setRemovingTerm(null);
                        }}
                        className="cursor-pointer rounded-lg bg-nevo-navy px-4 py-2 text-[13.5px] font-semibold text-nevo-cream transition-[filter] hover:brightness-110"
                      >
                        Remove this term
                      </button>
                      <button
                        type="button"
                        onClick={() => setRemovingTerm(null)}
                        className="cursor-pointer rounded-lg px-4 py-2 text-[13.5px] font-semibold text-nevo-near-black/70 transition-colors hover:bg-nevo-near-black/[0.06]"
                      >
                        Keep it
                      </button>
                    </div>
                  </div>
                ) : null}
                {/* D12b draws "Starts" and "Ends" over a term's dates, side by
                    side on the tablet frame as on desktop (24 Nov QA). The
                    words sit above the fields for the eye; each field keeps
                    its full name - "Term 2 starts" - for a screen reader. */}
                <div className="mt-3 flex gap-3">
                  <div className="min-w-0 flex-1">
                    <span aria-hidden className="mb-1 block text-[12.5px] text-nevo-near-black/68">
                      Starts
                    </span>
                    <input
                      type="date"
                      value={t.start}
                      onChange={(e) =>
                        setTerms(
                          terms.map((x, j) =>
                            j === i ? { ...x, start: e.target.value } : x,
                          ),
                        )
                      }
                      aria-label={`Term ${i + 1} starts`}
                      className={cn(S_FIELD, "w-full")}
                    />
                  </div>
                  <div className="min-w-0 flex-1">
                    <span aria-hidden className="mb-1 block text-[12.5px] text-nevo-near-black/68">
                      Ends
                    </span>
                    <input
                      type="date"
                      value={t.end}
                      onChange={(e) =>
                        setTerms(
                          terms.map((x, j) =>
                            j === i ? { ...x, end: e.target.value } : x,
                          ),
                        )
                      }
                      aria-label={`Term ${i + 1} ends`}
                      className={cn(S_FIELD, "w-full")}
                    />
                  </div>
                </div>

                {/* SCRUM-99's term row is "term name, start date, end date,
                    and an optional half-term break with its own two dates".
                    The pair had no fields at all - the type carried a dead
                    `halfTermBreak?: boolean` that nothing wrote and nothing
                    read, so a school could say a break existed but never
                    when, on the screen whose whole job is to say when. */}
                <div className="mt-3 flex gap-3">
                  <div className="flex-1">
                    <label
                      htmlFor={`half-start-${t.id}`}
                      className="mb-1 block text-[12.5px] text-nevo-near-black/68"
                    >
                      Half-term break starts (optional)
                    </label>
                    <input
                      id={`half-start-${t.id}`}
                      type="date"
                      value={t.halfTermStart ?? ""}
                      onChange={(e) =>
                        setTerms(
                          terms.map((x, j) =>
                            j === i
                              ? { ...x, halfTermStart: e.target.value }
                              : x,
                          ),
                        )
                      }
                      className={cn(S_FIELD, "w-full")}
                    />
                  </div>
                  <div className="flex-1">
                    <label
                      htmlFor={`half-end-${t.id}`}
                      className="mb-1 block text-[12.5px] text-nevo-near-black/68"
                    >
                      Half-term break ends (optional)
                    </label>
                    <input
                      id={`half-end-${t.id}`}
                      type="date"
                      value={t.halfTermEnd ?? ""}
                      onChange={(e) =>
                        setTerms(
                          terms.map((x, j) =>
                            j === i ? { ...x, halfTermEnd: e.target.value } : x,
                          ),
                        )
                      }
                      className={cn(S_FIELD, "w-full")}
                    />
                  </div>
                </div>

                {/* "A plain line under the offending row ... in navy not red."
                    No red anywhere in this console, and a term calendar being
                    half-entered is not an alarm. */}
                {issueFor(i) ? (
                  <p className="m-0 mt-2.5 text-[13px] leading-[1.5] text-nevo-navy">
                    {issueFor(i)!.message}
                  </p>
                ) : null}
              </div>
            ))}
          </div>

          {/*
            * CAPPED AT THREE, AND SAYING SO RATHER THAN JUST STOPPING.
            *
            * SCRUM-99 called this "a quiet action for schools running four
            * terms", and it was offered without limit - so a school added a
            * fourth term, filled in its date, pressed Save and was told it had
            * saved. `termStartDatesFrom` then cut the fourth date off before
            * the request was built.
            *
            * The cap is not ours to negotiate here (backend, 22 Sep: billing
            * issues one invoice per term start, so a fourth date is a fourth
            * invoice and a four-term calendar is a pricing decision). What IS
            * ours is not pretending the control exists and then quietly
            * undoing it. The schema advertises `maxItems: 3` precisely so the
            * inputs can stop before anyone submits.
            *
            * A LINE, NOT A DISABLED BUTTON. A control that can never re-enable
            * is not a state of the control, it is the absence of one - the
            * same reasoning `ConsoleSessionExpired` uses for a paused account.
            */}
          {terms.length < TERM_STARTS_STORED ? (
            <button
              type="button"
              onClick={() =>
                setTerms([
                  ...terms,
                  {
                    id: `term-${terms.length + 1}-${terms.length}`,
                    name: `Term ${terms.length + 1}`,
                    start: "",
                    end: "",
                  },
                ])
              }
              className="mt-3 cursor-pointer text-sm font-semibold text-nevo-navy hover:opacity-75"
            >
              Add a term
            </button>
          ) : (
            <p className="m-0 mt-3 max-w-[54ch] text-[12.5px] leading-[1.55] text-nevo-near-black/68">
              Nevo stores three term starts. Each one begins a billing period,
              so a fourth is a pricing change rather than a calendar setting -
              talk to us and we&rsquo;ll sort it out with you.
            </p>
          )}
          <p className="m-0 mt-2 text-[12.5px] text-nevo-near-black/68">
            {terms.length === 0
              ? "No terms set yet."
              : `${terms.length} ${terms.length === 1 ? "term" : "terms"} in your year.`}
          </p>
        </div>

        {unresolved ? (
          <p className="m-0 mt-5 text-[13px] font-medium text-nevo-navy">
            {unresolved}
          </p>
        ) : null}
        <SaveRow
          failureNote={calendarNote}
          phase={calendar}
          onSave={saveCalendar}
          disabled={issues.length > 0 || !sessionOk}
          dirty={calendarDirty}
        />
      </SettingsSection>

      {/* ----------------------------------------------------------- TAXONOMY */}
      <SettingsSection
        id="settings-year-groups"
        title="What year groups are called"
        note="These are only the names you see. The underlying year groups never change, so student records and comparisons across schools stay exactly as they are."
      >
        <div className="flex flex-col gap-2.5">
          {PRESETS.map((p) => (
            <button
              key={p.id}
              type="button"
              onClick={() => choosePreset(p.id)}
              aria-pressed={preset === p.id}
              className={cn(
                "cursor-pointer rounded-xl px-4 py-3.5 text-left transition-colors",
                preset === p.id
                  ? "border-2 border-nevo-navy bg-nevo-navy/[0.06]"
                  : "border border-nevo-near-black/12",
              )}
            >
              <span className="block text-[15px] font-semibold text-nevo-near-black">
                {p.name}
              </span>
              <span className="mt-0.5 block text-[13px] text-nevo-near-black/68">
                {p.examples.join(" · ")}
              </span>
            </button>
          ))}

          {/* CUSTOM IS A CARD, NOT AN ABSENCE. SCRUM-99's done-criterion is
              "Editing a label moves the preset to Custom rather than lying" -
              and with three cards and no fourth, a school that renamed one
              level went on being described as British while its labels were
              no longer British. It is not selectable: a school arrives here by
              editing, not by choosing. */}
          {preset === "custom" ? (
            <div className="rounded-xl border-2 border-nevo-navy bg-nevo-navy/[0.06] px-4 py-3.5">
              <span className="block text-[15px] font-semibold text-nevo-near-black">
                Custom
              </span>
              <span className="mt-0.5 block text-[13px] text-nevo-near-black/68">
                Your own names, edited below.
              </span>
            </div>
          ) : null}
        </div>

        {preset === "custom" ? (
          <div className="mt-4 flex flex-wrap items-center gap-3">
            <p className="m-0 text-[13px] text-nevo-near-black/68">
              You&rsquo;ve edited a label, so this is a custom set now.
            </p>
            <button
              type="button"
              onClick={() => choosePreset("nigerian")}
              className="cursor-pointer text-[13px] font-semibold text-nevo-navy hover:opacity-75"
            >
              Back to Nigerian
            </button>
          </div>
        ) : null}

        {pendingPreset ? (
          <div className="mt-4 rounded-[10px] bg-nevo-violet/[0.18] px-4 py-3">
            <p className="m-0 text-[13.5px] leading-[1.5] text-nevo-navy">
              Switching to {pendingName} replaces{" "}
              {replaced === 1 ? "one of your own names" : `${replaced} of your own names`} with
              its labels. Nothing about the year groups themselves changes.
            </p>
            <div className="mt-3 flex gap-2.5">
              <button
                type="button"
                onClick={() => applyPreset(pendingPreset)}
                className="cursor-pointer rounded-lg bg-nevo-navy px-4 py-2 text-[13.5px] font-semibold text-nevo-cream transition-[filter] hover:brightness-110"
              >
                Replace them
              </button>
              <button
                type="button"
                onClick={() => setPendingPreset(null)}
                className="cursor-pointer rounded-lg px-4 py-2 text-[13.5px] font-semibold text-nevo-near-black/70 transition-colors hover:bg-nevo-near-black/[0.06]"
              >
                Keep mine
              </button>
            </div>
          </div>
        ) : null}

        <div className="mt-6 flex flex-col gap-2">
          {YEAR_GROUPS.map((yg) => (
            <div key={yg} className="flex items-center gap-3">
              <span className="w-16 flex-none font-mono text-[12px] uppercase text-nevo-near-black/68">
                {yg}
              </span>
              <input
                value={labels[yg] ?? defaultYearGroupLabel(yg)}
                onChange={(e) => {
                  const v = e.target.value;
                  setLabels((prev) => {
                    const next = { ...prev };
                    if (!v.trim() || v === defaultYearGroupLabel(yg)) delete next[yg];
                    else next[yg] = v;
                    return next;
                  });
                }}
                aria-label={`Label for ${yg}`}
                className={cn(S_FIELD, "flex-1")}
              />
            </div>
          ))}
        </div>
        {/* Was "...and in the teacher and parent views". Neither reads these
            labels - the promise was ahead of the build - so it names only
            where they genuinely appear: everywhere in this console, now that
            the shell installs them (`useYearGroupLabels`). */}
        <p className="m-0 mt-3 text-[12.5px] leading-[1.5] text-nevo-near-black/68">
          These labels appear across your admin console &ndash; on classes,
          student records, reports, and the names Nevo composes when you add
          several classes at once.
        </p>

        {/* SCRUM-99, D12.4: "plus a line noting the change is now live on
            every screen" - the labels are read through one lookup. */}
        <SaveRow
          phase={taxonomy}
          onSave={saveTaxonomy}
          dirty={taxonomyDirty}
          savedNote="Now live on every screen."
        />
      </SettingsSection>

      {/* ---------------------------------------------------------- PROMOTION */}
      <SettingsSection id="settings-promotion" title="Moving everyone up a year">
        <NotBuiltNote>
          Promotion isn&rsquo;t available yet. It needs to move every year group
          up together, retire the leavers, and stay undoable for a week
          afterwards - and none of that is built on our side yet, so
          there&rsquo;s nothing here that would half-work. We&rsquo;ll tell you
          when it lands.
        </NotBuiltNote>
      </SettingsSection>
      </fieldset>
      {/* "Share feedback" moved to the foot of SettingsView - see there. */}
    </>
  );
}

/** L75: YYYY/YYYY with consecutive years, as the server validates it. */
function isAcademicSession(value: string): boolean {
  const m = /^(\d{4})\/(\d{4})$/.exec(value);
  return m !== null && Number(m[2]) === Number(m[1]) + 1;
}
