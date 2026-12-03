"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Button } from "@/components/shared";
import { SIGN_IN_OURS_COPY } from "@/components/student/Auth/signInMoments";
import { ApiError } from "@/lib/api/client";
import { meAccountApi } from "@/lib/api/me/account";
import { cn } from "@/lib/utils";
import { holdSignUp } from "./heldSignUp";
import { MeDoorFrame, MeDoorWorking } from "./MeDoorFrame";
import { MeField } from "./MeField";
import { ME_SIGN_IN } from "./MeWelcome";

/** 51, the code screen. */
export const ME_VERIFY = "/me/verify";

/**
 * THE TERMS TICK - HELD (ME-C1, ME-D6). The API refuses a sign-up without
 * `acceptTerms: true`, and for an adult that tick records their agreement to
 * how Nevo prepares lessons, processing outside Nigeria included. No frame
 * draws it and nobody has worded it, so there is no tick yet - and with no
 * tick, nothing is sent: an agreement nobody was shown is never recorded on
 * their behalf. Lydia's line and its link go here.
 */
export interface SignUpTerms {
  line: React.ReactNode;
}
export const SIGN_UP_TERMS: SignUpTerms | null = null;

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
  const beforeBirthday =
    month < mo || (month === mo && today.getDate() < d);
  return today.getFullYear() - y - (beforeBirthday ? 1 : 0) < 18;
}

type Field = "firstName" | "email" | "password" | "dateOfBirth";
const FIELDS: Field[] = ["firstName", "email", "password", "dateOfBirth"];

/** The fields a 422's list names, by the last part of each `location`. */
function fieldsNamedIn(detail: unknown): Set<Field | "acceptTerms"> {
  const named = new Set<Field | "acceptTerms">();
  const inner =
    detail && typeof detail === "object"
      ? (detail as { detail?: unknown }).detail
      : null;
  const errors =
    inner && typeof inner === "object"
      ? (inner as { errors?: unknown }).errors
      : null;
  if (!Array.isArray(errors)) return named;
  for (const e of errors) {
    const loc = (e as { location?: unknown })?.location;
    const last = Array.isArray(loc) ? loc[loc.length - 1] : null;
    if (last === "acceptTerms" || FIELDS.includes(last as Field)) {
      named.add(last as Field | "acceptTerms");
    }
  }
  return named;
}

/**
 * 50 REGISTRATION (`Individual Learner/50 Registration`, `Nevo Registration
 * Frame`): one form, one Create account. Every word is the frame's; its seven
 * strings and the guardian copy are approved.
 *
 *  - The guardian field appears inline, with its note, as one violet group,
 *    the moment the declared date of birth is under 18. It never blocks:
 *    Create account stays pressable with it empty, because consent gates
 *    uploading and nothing else (52 picks it up).
 *  - The guardian's address is held by the app and NEVER sent with
 *    `register` (`heldSignUp`); it goes once the code is in.
 *  - `register` answers 202 for every address, so the screen always goes on
 *    to the code and never says whether an address already has an account.
 *  - Field errors: a blank field, or a field a 422 names, is marked (violet,
 *    never red) and nothing is said - no line is written for any (ME-C1).
 *  - Working: the navy ring and "Setting up your account".
 */
export function MeSignUp({ terms = SIGN_UP_TERMS }: { terms?: SignUpTerms | null }) {
  const router = useRouter();
  const [values, setValues] = useState<Record<Field, string>>({
    firstName: "",
    email: "",
    password: "",
    dateOfBirth: "",
  });
  const [under, setUnder] = useState<boolean | null>(null);
  const [guardian, setGuardian] = useState("");
  const [ticked, setTicked] = useState(false);
  const [invalid, setInvalid] = useState<Set<Field | "acceptTerms">>(new Set());
  const [working, setWorking] = useState(false);
  const [failed, setFailed] = useState(false);

  const set = (field: Field, value: string) => {
    setValues((v) => ({ ...v, [field]: value }));
    setInvalid((s) => {
      if (!s.has(field)) return s;
      const next = new Set(s);
      next.delete(field);
      return next;
    });
    if (field === "dateOfBirth") setUnder(isUnder18(value, new Date()));
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFailed(false);
    const missing = new Set<Field | "acceptTerms">(
      FIELDS.filter((f) => !values[f].trim()),
    );
    if (terms && !ticked) missing.add("acceptTerms");
    // No tick to give (`terms` null): nothing is agreed, so nothing is sent.
    if (missing.size || !terms || !ticked) {
      setInvalid(missing);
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
      if (cause instanceof ApiError && cause.status === 422) {
        setInvalid(fieldsNamedIn(cause.detail));
        return;
      }
      setFailed(true);
    }
  };

  if (working) {
    return (
      <MeDoorFrame>
        <MeDoorWorking line="Setting up your account" />
      </MeDoorFrame>
    );
  }

  return (
    <MeDoorFrame top={under === true}>
      <form noValidate onSubmit={submit} className="flex w-full flex-col items-center">
        <h1 className="mb-2.5 text-[23px] font-semibold tracking-[-0.012em] text-nevo-near-black md:text-[28px] xl:text-[30px]">
          Create your account
        </h1>
        <MeField
          label="First name"
          name="firstName"
          autoComplete="given-name"
          value={values.firstName}
          invalid={invalid.has("firstName")}
          onChange={(e) => set("firstName", e.target.value)}
          className="mt-3.5"
        />
        <MeField
          label="Email"
          name="email"
          type="email"
          autoComplete="email"
          inputMode="email"
          value={values.email}
          invalid={invalid.has("email")}
          onChange={(e) => set("email", e.target.value)}
          className="mt-3.5"
        />
        <MeField
          label="Password"
          name="password"
          type="password"
          autoComplete="new-password"
          value={values.password}
          invalid={invalid.has("password")}
          onChange={(e) => set("password", e.target.value)}
          className="mt-3.5"
        />
        <MeField
          label="Date of birth"
          name="dateOfBirth"
          type="date"
          autoComplete="bday"
          value={values.dateOfBirth}
          invalid={invalid.has("dateOfBirth")}
          onChange={(e) => set("dateOfBirth", e.target.value)}
          className="mt-3.5"
        />

        {under ? (
          <div className="mt-[18px] flex w-full max-w-[420px] flex-col rounded-[10px] bg-nevo-violet/14 p-3.5 motion-safe:animate-in motion-safe:fade-in motion-safe:slide-in-from-top-1 motion-safe:duration-[260ms]">
            <MeField
              inset
              label="Your parent or guardian's email"
              name="guardianContact"
              type="email"
              autoComplete="off"
              inputMode="email"
              value={guardian}
              onChange={(e) => setGuardian(e.target.value)}
            />
            <p className="mx-0.5 mt-3 mb-0.5 text-left text-[13.5px] leading-[1.6] text-nevo-violet-text">
              Because you are under 18, a parent or guardian needs to agree
              before you can upload your own material. Enter their email and
              we will send them a short page to read. You can start using Nevo
              straight away while you wait.
            </p>
          </div>
        ) : null}

        {terms ? (
          <label
            className={cn(
              "mt-[18px] flex w-full max-w-[420px] cursor-pointer items-start gap-3 rounded-[10px] text-left text-[14.5px] leading-[1.5] text-nevo-near-black/82",
              invalid.has("acceptTerms") && "ring-[3px] ring-nevo-violet/[0.28]",
            )}
          >
            <input
              type="checkbox"
              name="acceptTerms"
              checked={ticked}
              aria-invalid={invalid.has("acceptTerms") || undefined}
              onChange={(e) => {
                setTicked(e.target.checked);
                setInvalid((s) => {
                  const next = new Set(s);
                  next.delete("acceptTerms");
                  return next;
                });
              }}
              className="mt-0.5 size-5 flex-none cursor-pointer accent-nevo-navy"
            />
            <span>{terms.line}</span>
          </label>
        ) : null}

        {failed ? (
          <p
            role="alert"
            className="mt-3.5 w-full max-w-[420px] rounded-[10px] bg-nevo-violet/14 px-4 py-3.5 text-left text-[14.5px] leading-[1.5] text-nevo-violet-text"
          >
            {SIGN_IN_OURS_COPY}
          </p>
        ) : null}

        <Button type="submit" className="mt-[26px] w-full max-w-[420px] text-base">
          Create account
        </Button>
        <div className="mt-4 flex justify-center">
          <Button asChild variant="ghost" className="h-11 text-[15px] font-medium">
            <Link href={ME_SIGN_IN}>I already have an account</Link>
          </Button>
        </div>
      </form>
    </MeDoorFrame>
  );
}
