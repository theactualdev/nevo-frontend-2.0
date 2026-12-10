"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useId, useRef, useState } from "react";
import { Button } from "@/components/shared";
import { ApiError } from "@/lib/api/client";
import { meAccountApi } from "@/lib/api/me/account";
import { ME_SIGN_IN, ME_VERIFY } from "@/lib/api/me/doors";
import { ME_DOOR_LINES } from "./doorLines";
import { holdSignUp } from "./heldSignUp";
import { MeDoorWorking } from "./MeDoorFrame";
import { MeField } from "./MeField";
import { MeLockupDoor } from "./MeLockupDoor";

/**
 * Frame 50's words, and Lydia's ruling 16 (6 Dec) for the tick and the error
 * lines - verbatim. Two of her nine lines are retired (8 Dec, §11):
 *  - "An account already exists with this email. Sign in instead." Rule 10:
 *    `POST /auth/register` answers the same 202 whether or not the address is
 *    taken, so nothing here can know. Emailing that address instead is
 *    Teslim's (ME-K21); until then it gets no code.
 *  - "The two passwords do not match." Frame 50 draws one password field, and
 *    the API takes one.
 * Her 8 Dec words: the date of birth's three lines (§10, in `doorLines`), the
 * failure line, which is frame 50's (§12), and the guardian field's two
 * (§23, M34).
 */
export const ME_SIGN_UP_COPY = {
  heading: "Create your account",
  firstName: "First name",
  email: "Email",
  password: "Password",
  dateOfBirth: "Date of birth",
  guardian: "Your parent or guardian's email",
  guardianNote:
    "Because you are under 18, a parent or guardian needs to agree before you can upload your own material. Enter their email and we will send them a short page to read. You can start using Nevo straight away while you wait.",
  create: "Create account",
  haveAccount: "Already have an account?",
  signIn: "Sign in",
  working: "Setting up your account",
  /** One sentence, ticked or not; both titles are links. */
  terms: {
    before: "I have read and agree to Nevo's ",
    terms: "Terms of Service",
    and: " and ",
    privacy: "Privacy Policy",
    after: ".",
  },
  nameEmpty: "Enter your name to continue.",
  emailEmpty: "Enter your email address.",
  emailMalformed: "That email address does not look complete. Check it and try again.",
  passwordEmpty: "Choose a password.",
  passwordShort: "Use at least 8 characters.",
  termsUnticked: "Tick the box to continue.",
  guardianMalformed: "Enter an email address.",
  guardianIsYou: "Use a parent or guardian's address, not your own.",
  ours: "Something went wrong setting up your account. What you typed is still here, so try again.",
} as const;

/** The API's floor (`RegisterRequest`, min_length=8) and Lydia's: length, nothing else. */
export const ME_PASSWORD_MIN = 8;
/** Something before an @, something after it with a dot in it, and no spaces. */
const LOOKS_COMPLETE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/**
 * UNDER 18 BY THE DECLARED DATE OF BIRTH - the one sanctioned client
 * computation on /me (plan, section 0, rule 3). It only reveals the guardian
 * field: "Nevo asks and believes the answer", and from here the server's
 * consent state decides everything. Null until a whole date is typed.
 */
export function isUnder18(dateOfBirth: string, today: Date): boolean | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateOfBirth);
  if (!m) return null;
  const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])];
  const month = today.getMonth() + 1;
  const beforeBirthday = month < mo || (month === mo && today.getDate() < d);
  return today.getFullYear() - y - (beforeBirthday ? 1 : 0) < 18;
}

type Field = "firstName" | "email" | "password" | "dateOfBirth";
type Checked = Field | "guardianContact" | "acceptTerms";
const FIELDS: Field[] = ["firstName", "email", "password", "dateOfBirth"];
const ORDER: Checked[] = [...FIELDS, "guardianContact", "acceptTerms"];

/**
 * What is wrong with each field: a line, or null for a field marked with no
 * line - one set to null in `doorLines`, and anything the server refuses that
 * no line covers.
 */
type Problems = Map<Checked, string | null>;

/**
 * The guardian's address (her §23, M34). It may be left empty, but what is
 * typed must be an address, and not the learner's own. The server refuses
 * both when it sends the invite after the code (67f0a00: `EmailStr`, and
 * `guardian_contact_is_learner`, which compares the two trimmed and
 * casefolded), so each is caught here, where it can still be changed.
 */
function guardianProblem(guardian: string, email: string): string | null {
  const address = guardian.trim();
  if (!address) return null;
  if (!LOOKS_COMPLETE.test(address)) return ME_SIGN_UP_COPY.guardianMalformed;
  if (address.toLowerCase() === email.trim().toLowerCase()) return ME_SIGN_UP_COPY.guardianIsYou;
  return null;
}

/** `guardian` is what was typed for the guardian, or "" when the field is not shown. */
function problemsIn(values: Record<Field, string>, guardian: string, ticked: boolean): Problems {
  const found: Problems = new Map();
  if (!values.firstName.trim()) found.set("firstName", ME_SIGN_UP_COPY.nameEmpty);
  const email = values.email.trim();
  if (!email) found.set("email", ME_SIGN_UP_COPY.emailEmpty);
  else if (!LOOKS_COMPLETE.test(email)) found.set("email", ME_SIGN_UP_COPY.emailMalformed);
  if (!values.password) found.set("password", ME_SIGN_UP_COPY.passwordEmpty);
  else if (values.password.length < ME_PASSWORD_MIN) {
    found.set("password", ME_SIGN_UP_COPY.passwordShort);
  }
  if (isUnder18(values.dateOfBirth, new Date()) === null) {
    // Empty is the one case seen here; a partial date reads as empty in a
    // date field. The server judges every whole date.
    found.set("dateOfBirth", values.dateOfBirth ? null : ME_DOOR_LINES.dateOfBirthEmpty);
  }
  const guardianLine = guardianProblem(guardian, values.email);
  if (guardianLine) found.set("guardianContact", guardianLine);
  if (!ticked) found.set("acceptTerms", ME_SIGN_UP_COPY.termsUnticked);
  return found;
}

/**
 * The fields a 422's list names, by the last part of each `location`, each
 * with the error's `type` ("" when it gave none). Its words are never read.
 */
function fieldsNamedIn(detail: unknown): Map<Checked, string> {
  const named = new Map<Checked, string>();
  const inner = detail && typeof detail === "object" ? (detail as { detail?: unknown }).detail : null;
  const errors = inner && typeof inner === "object" ? (inner as { errors?: unknown }).errors : null;
  if (!Array.isArray(errors)) return named;
  for (const e of errors) {
    const loc = (e as { location?: unknown })?.location;
    const last = Array.isArray(loc) ? loc[loc.length - 1] : null;
    const type = (e as { type?: unknown })?.type;
    if (ORDER.includes(last as Checked)) {
      named.set(last as Checked, typeof type === "string" ? type : "");
    }
  }
  return named;
}

/** The date of birth's two refusals, by their own types (ME-K23, live 0cc6e3a). */
const DATE_OF_BIRTH_IN_FUTURE = "date_of_birth_in_future";
const DATE_OF_BIRTH_IMPLAUSIBLE = "date_of_birth_implausible";

/**
 * A field the server refused, in the line that is true of it, if one is.
 *
 * The date of birth's two refusals each have their own type since 0cc6e3a
 * (ME-K23, `RegisterRequest._plausible`), and Lydia's two lines are keyed on
 * them, never on the server's words. Any other type, and the field is marked
 * with no line: nothing here guesses which of her lines is meant.
 */
function serverLine(field: Checked, values: Record<Field, string>, type: string): string | null {
  if (field === "email") return ME_SIGN_UP_COPY.emailMalformed;
  if (field === "acceptTerms") return ME_SIGN_UP_COPY.termsUnticked;
  if (field === "password" && values.password.length < ME_PASSWORD_MIN) {
    return ME_SIGN_UP_COPY.passwordShort;
  }
  if (field === "firstName" && !values.firstName.trim()) return ME_SIGN_UP_COPY.nameEmpty;
  if (field === "dateOfBirth") {
    if (type === DATE_OF_BIRTH_IN_FUTURE) return ME_DOOR_LINES.dateOfBirthNotPast;
    if (type === DATE_OF_BIRTH_IMPLAUSIBLE) return ME_DOOR_LINES.dateOfBirthOver120;
  }
  return null;
}

/**
 * 50 REGISTRATION (`Individual Learner/50 Registration`, `Nevo Registration
 * Frame`, redrawn on the splash's lockup 4 Dec): one form, one Create
 * account. The frame's words, and ruling 16's tick and lines.
 *
 *  - The guardian field appears inline, with its note, as one violet group,
 *    the moment the declared date of birth is under 18. Empty, it never
 *    blocks: Create account stays pressable, because consent gates uploading
 *    and nothing else. Typed in, it must be an address and not the learner's
 *    own (her §23, M34), each with her line beneath it. Changing their own
 *    address takes the own-address line away, as it may no longer be true.
 *  - The guardian's address is held by the app and NEVER sent with
 *    `register`, which takes none (`heldSignUp`): `POST /me/guardian-invite`
 *    needs the session the code makes.
 *  - THE TICK - built, not drawn: the API refuses a sign-up without
 *    `acceptTerms: true`, and ruling 16 words it, but frame 50 has no place
 *    for it. It sits above the failure line and Create account. Unticked,
 *    nothing is sent. Its links open the documents in a new tab, so nothing
 *    typed here is lost.
 *  - A field in error is marked as the house marks one - violet, never red -
 *    with its ruled line beneath (frame 50 draws no error state; the lines
 *    sit as sign-in's do). Nothing is sent, and the first one is focused.
 *    The date of birth's lines are hers (`doorLines`).
 *  - `register` answers 202 for every address, so the screen always goes on
 *    to the code and never says whether an address already has an account.
 *  - Working: the navy ring and "Setting up your account".
 *  - Anything else the server answers - down, unreachable, sign-up switched
 *    off (404) - is frame 50's line (her §12), which says what was typed
 *    stays; it does, and Create account stays pressable.
 */
export function MeSignUp() {
  const router = useRouter();
  const formRef = useRef<HTMLFormElement>(null);
  const ids = useId();
  const [values, setValues] = useState<Record<Field, string>>({
    firstName: "",
    email: "",
    password: "",
    dateOfBirth: "",
  });
  const [under, setUnder] = useState<boolean | null>(null);
  const [guardian, setGuardian] = useState("");
  const [ticked, setTicked] = useState(false);
  const [problems, setProblems] = useState<Problems>(new Map());
  const [working, setWorking] = useState(false);
  const [failed, setFailed] = useState(false);

  /** Take a field's line away: any line, or only `only` when it is given. */
  const clear = (field: Checked, only?: string) =>
    setProblems((p) => {
      if (!p.has(field) || (only !== undefined && p.get(field) !== only)) return p;
      const next = new Map(p);
      next.delete(field);
      return next;
    });

  const set = (field: Field, value: string) => {
    setValues((v) => ({ ...v, [field]: value }));
    clear(field);
    if (field === "email") clear("guardianContact", ME_SIGN_UP_COPY.guardianIsYou);
    if (field === "dateOfBirth") setUnder(isUnder18(value, new Date()));
  };

  const show = (found: Problems) => {
    setProblems(found);
    const first = ORDER.find((f) => found.has(f));
    if (first) {
      requestAnimationFrame(() =>
        formRef.current?.querySelector<HTMLInputElement>(`[name="${first}"]`)?.focus(),
      );
    }
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFailed(false);
    const found = problemsIn(values, under ? guardian : "", ticked);
    if (found.size) {
      show(found);
      return;
    }
    setWorking(true);
    const email = values.email.trim();
    try {
      await meAccountApi.register({
        firstName: values.firstName.trim(),
        email,
        password: values.password,
        dateOfBirth: values.dateOfBirth,
        acceptTerms: true,
      });
      const guardianContact = under ? guardian.trim() : "";
      holdSignUp({ email, ...(guardianContact ? { guardianContact } : {}) });
      router.push(ME_VERIFY);
    } catch (cause) {
      setWorking(false);
      const named = cause instanceof ApiError && cause.status === 422 ? fieldsNamedIn(cause.detail) : null;
      if (named?.size) {
        show(new Map([...named].map(([f, type]) => [f, serverLine(f, values, type)])));
        return;
      }
      setFailed(true);
    }
  };

  if (working) {
    return (
      <MeLockupDoor>
        <MeDoorWorking line={ME_SIGN_UP_COPY.working} />
      </MeLockupDoor>
    );
  }

  const lineId = (field: Checked) => `${ids}-${field}`;
  const tickId = `${ids}-tick`;
  const described = (field: Checked) => (problems.get(field) ? lineId(field) : undefined);
  const line = (field: Checked) => {
    const words = problems.get(field);
    return words ? (
      <p
        id={lineId(field)}
        className="mt-1.5 w-full max-w-[420px] text-left text-[13.5px] leading-[1.5] text-nevo-violet-text"
      >
        {words}
      </p>
    ) : null;
  };
  const field = (name: Field, input: Omit<React.ComponentProps<typeof MeField>, "label" | "name">) => (
    <>
      <MeField
        {...input}
        label={ME_SIGN_UP_COPY[name]}
        name={name}
        value={values[name]}
        invalid={problems.has(name)}
        aria-describedby={described(name)}
        onChange={(e) => set(name, e.target.value)}
        className="mt-3.5"
      />
      {line(name)}
    </>
  );

  return (
    <MeLockupDoor>
      <form ref={formRef} noValidate onSubmit={submit} className="flex w-full flex-col items-center">
        <h1 className="mb-2.5 text-[23px] leading-[1.2] font-semibold tracking-[-0.012em] text-nevo-near-black md:text-[28px] xl:text-[30px]">
          {ME_SIGN_UP_COPY.heading}
        </h1>
        {field("firstName", { autoComplete: "given-name" })}
        {field("email", { type: "email", autoComplete: "email", inputMode: "email" })}
        {field("password", { type: "password", autoComplete: "new-password" })}
        {field("dateOfBirth", { type: "date", autoComplete: "bday" })}

        {under ? (
          <div className="mt-[18px] flex w-full max-w-[420px] flex-col rounded-[10px] bg-nevo-violet/14 p-3.5 motion-safe:animate-in motion-safe:fade-in motion-safe:slide-in-from-top-1 motion-safe:duration-[260ms] motion-safe:ease-[cubic-bezier(0.22,1,0.36,1)]">
            <MeField
              inset
              label={ME_SIGN_UP_COPY.guardian}
              name="guardianContact"
              type="email"
              autoComplete="off"
              inputMode="email"
              value={guardian}
              invalid={problems.has("guardianContact")}
              aria-describedby={described("guardianContact")}
              onChange={(e) => {
                setGuardian(e.target.value);
                clear("guardianContact");
              }}
            />
            {line("guardianContact")}
            <p className="mx-0.5 mt-3 mb-0.5 text-left text-[13.5px] leading-[1.6] text-nevo-violet-text">
              {ME_SIGN_UP_COPY.guardianNote}
            </p>
          </div>
        ) : null}

        <div className="mt-[18px] flex w-full max-w-[420px] items-start gap-[11px] text-left">
          <span className="relative mt-px flex size-[22px] flex-none">
            <input
              id={tickId}
              type="checkbox"
              name="acceptTerms"
              checked={ticked}
              aria-invalid={problems.has("acceptTerms") || undefined}
              aria-describedby={described("acceptTerms")}
              onChange={(e) => {
                setTicked(e.target.checked);
                clear("acceptTerms");
              }}
              className="peer size-[22px] cursor-pointer appearance-none rounded-[4px] border-[1.5px] border-nevo-navy/30 bg-nevo-cream-elevated checked:border-nevo-navy checked:bg-nevo-navy focus-visible:ring-[3px] focus-visible:ring-nevo-navy/35 focus-visible:outline-none aria-invalid:border-nevo-violet aria-invalid:ring-[3px] aria-invalid:ring-nevo-violet/[0.28]"
            />
            <svg
              aria-hidden="true"
              viewBox="0 0 24 24"
              fill="none"
              className="pointer-events-none absolute inset-0 m-auto hidden size-[13px] peer-checked:block"
            >
              <path
                d="M5 12.5l4.2 4.2L19 7"
                stroke="currentColor"
                strokeWidth="3"
                strokeLinecap="round"
                strokeLinejoin="round"
                className="text-nevo-cream"
              />
            </svg>
          </span>
          <label
            htmlFor={tickId}
            className="cursor-pointer text-[14.5px] leading-[1.5] text-nevo-near-black/82"
          >
            {ME_SIGN_UP_COPY.terms.before}
            <Link
              href="/legal/terms"
              target="_blank"
              rel="noopener noreferrer"
              className="font-medium text-nevo-navy underline underline-offset-2"
            >
              {ME_SIGN_UP_COPY.terms.terms}
            </Link>
            {ME_SIGN_UP_COPY.terms.and}
            <Link
              href="/legal/privacy"
              target="_blank"
              rel="noopener noreferrer"
              className="font-medium text-nevo-navy underline underline-offset-2"
            >
              {ME_SIGN_UP_COPY.terms.privacy}
            </Link>
            {ME_SIGN_UP_COPY.terms.after}
          </label>
        </div>
        {line("acceptTerms")}

        {failed ? (
          <p
            role="alert"
            className="mt-[18px] w-full max-w-[420px] rounded-[10px] bg-nevo-violet/14 px-4 py-3.5 text-left text-[14.5px] leading-[1.5] text-nevo-violet-text"
          >
            {ME_SIGN_UP_COPY.ours}
          </p>
        ) : null}

        <Button type="submit" className="mt-[26px] h-13 w-full max-w-[420px] text-base">
          {ME_SIGN_UP_COPY.create}
        </Button>
        <div className="mt-4 flex justify-center">
          <Link
            href={ME_SIGN_IN}
            // Frame 50's nevo-press (the Hub, 9 Dec). Tailwind 4 presses with
            // the `scale` property, so `scale` is what eases.
            className="inline-flex h-11 cursor-pointer items-center justify-center rounded-[10px] px-4 text-[15px] font-medium text-nevo-navy outline-none [transition:scale_120ms_ease-out,filter_150ms_ease] hover:brightness-[0.985] focus-visible:ring-[3px] focus-visible:ring-nevo-navy/35 active:scale-[0.99]"
          >
            {ME_SIGN_UP_COPY.haveAccount}{" "}
            <span className="ml-1.5 font-semibold">{ME_SIGN_UP_COPY.signIn}</span>
          </Link>
        </div>
      </form>
    </MeLockupDoor>
  );
}
