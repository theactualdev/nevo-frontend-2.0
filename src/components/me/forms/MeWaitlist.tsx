"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { MeDoorFrame } from "@/components/me/account/MeDoorFrame";
import { MeField } from "@/components/me/account/MeField";
import { Button } from "@/components/shared/Button";
import { canGoBack, ErrorScreen } from "@/components/shared/SystemScreens";
import { ApiError } from "@/lib/api/client";
import {
  meFormsApi,
  ME_WAITLIST_NOTE_MAX,
  type MeWaitlistEntry,
} from "@/lib/api/me/forms";
import { invalidFields } from "@/lib/api/me/validation";
import { cn } from "@/lib/utils";
import {
  FORM_SLOT_EMAIL,
  FORM_SLOT_FOOT,
  FORM_SLOT_HEAD,
  FORM_SLOT_LINE,
  FormSlotSent,
} from "./FormSlot";

/**
 * 59 WAITLIST (`59 Waitlist`, drawn in `Nevo Form Slot Frame` as screen
 * "waitlist"): the pre-launch door, form and sent. Public and outside /me - no
 * session, no account, nothing from /me's providers. Every word is the
 * frame's, approved and verbatim (frame 59's notes).
 *
 * The enquiry's undrawn states, as the Hub ruled them for both (5 Dec):
 *  - Join is always pressable. A blank address, or one that is not the shape
 *    of one, is marked and focused and nothing is sent; a 422 marks and
 *    focuses the field it names. No line is written for either.
 *  - Anything else that stops the send - a 422 naming no field drawn here
 *    included, which is ours to fix - is board 28's error, reported. Try
 *    again sends what was typed; Go back returns to the form with every word
 *    in it.
 *  - Sent: the address it went to, and Back.
 *
 * Every send emails the team: nothing automated may submit this form.
 */
export function MeWaitlist() {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [note, setNote] = useState("");
  const [invalid, setInvalid] = useState<Field[]>([]);
  // A new object on every press and every answer, so the same field is moved
  // to again, and typing - which only clears marks - never moves anyone.
  const [moveTo, setMoveTo] = useState<{ field: Field } | null>(null);
  const [screen, setScreen] = useState<Screen>("form");
  const [sending, setSending] = useState(false);
  const inFlight = useRef(false);
  const [failure, setFailure] = useState<unknown>(undefined);
  const [sentTo, setSentTo] = useState("");
  const emailRef = useRef<HTMLInputElement>(null);
  const noteRef = useRef<HTMLInputElement>(null);

  // After the render that draws the marks: a 422 on Try again comes back from
  // board 28, where the fields are not drawn yet.
  useEffect(() => {
    if (!moveTo) return;
    ({ email: emailRef, note: noteRef })[moveTo.field].current?.focus();
  }, [moveTo]);

  const mark = (fields: Field[]) => {
    setInvalid(fields);
    setMoveTo({ field: fields[0] });
  };
  const clear = (field: Field) =>
    setInvalid((f) => (f.includes(field) ? f.filter((x) => x !== field) : f));

  const send = async () => {
    if (inFlight.current) return;
    const address = email.trim();
    if (!FORM_SLOT_EMAIL.test(address)) {
      mark(["email"]);
      return;
    }
    inFlight.current = true;
    setSending(true);
    try {
      await meFormsApi.joinWaitlist(waitlistBody(address, note));
      setSentTo(address);
      setScreen("sent");
    } catch (cause) {
      const named =
        cause instanceof ApiError && cause.status === 422 ? fieldsNamed(cause.detail) : [];
      if (named.length) {
        mark(named);
        setScreen("form");
      } else {
        setFailure(cause);
        setScreen("error");
      }
    } finally {
      inFlight.current = false;
      setSending(false);
    }
  };

  if (screen === "error") {
    return (
      <ErrorScreen
        error={failure}
        retrying={sending}
        retry={() => void send()}
        onBack={() => setScreen("form")}
      />
    );
  }

  return (
    <MeDoorFrame>
      <div data-me-waitlist={screen} className="flex w-full flex-col items-center">
        {screen === "sent" ? (
          <FormSlotSent
            heading="You are on the list"
            line={`We will write to ${sentTo} as soon as Nevo opens.`}
            onBack={() => {
              if (cameFromOurSite(document.referrer, window.location.origin, window.history.length)) {
                router.back();
              } else {
                router.push(LANDING);
              }
            }}
          />
        ) : (
          <form
            noValidate
            onSubmit={(e) => {
              e.preventDefault();
              void send();
            }}
            className="flex w-full flex-col items-center"
          >
            <h1 className={FORM_SLOT_HEAD}>Join the waitlist</h1>
            <p className={FORM_SLOT_LINE}>
              Nevo opens to individual learners soon, and we will write to you
              the moment it does.
            </p>
            <p className={cn(FORM_SLOT_LINE, "mt-[9px]")}>
              Tell us what you are studying if you like, so we know what to
              have ready.
            </p>
            <MeField
              ref={emailRef}
              label="Your email"
              name="email"
              type="email"
              autoComplete="email"
              inputMode="email"
              value={email}
              invalid={invalid.includes("email")}
              onChange={(e) => {
                setEmail(e.target.value);
                clear("email");
              }}
              className="mt-3.5"
            />
            <MeField
              ref={noteRef}
              label="What are you studying? (optional)"
              name="note"
              autoComplete="off"
              maxLength={ME_WAITLIST_NOTE_MAX}
              value={note}
              invalid={invalid.includes("note")}
              onChange={(e) => {
                setNote(e.target.value);
                clear("note");
              }}
              className="mt-3.5"
            />
            <Button type="submit" className="mt-[26px] w-full max-w-[420px] text-base">
              Join the waitlist
            </Button>
            <p className={FORM_SLOT_FOOT}>We will only write to you about this.</p>
          </form>
        )}
      </div>
    </MeDoorFrame>
  );
}

type Screen = "form" | "sent" | "error";
type Field = "email" | "note";

/** Where Back goes when the visitor did not come from a page of ours. */
const LANDING = "/";

/**
 * Back returns to the page before only when that page was ours: a visitor who
 * followed a launch post in is taken to the landing page, never back out to
 * the post. `referrer` is the page that loaded this one; a same-site page
 * sends its full address, another site at most its origin, and a typed or
 * pasted address nothing.
 */
export function cameFromOurSite(referrer: string, origin: string, historyLength: number): boolean {
  if (!canGoBack(historyLength) || !referrer) return false;
  try {
    return new URL(referrer).origin === origin;
  } catch {
    return false;
  }
}

/** The fields a 422 names that this form draws, in the server's order. */
function fieldsNamed(detail: unknown): Field[] {
  return invalidFields(detail).filter((f): f is Field => f === "email" || f === "note");
}

/** What goes to the server: the address trimmed, and a note only when there is something in it. */
export function waitlistBody(email: string, note: string): MeWaitlistEntry {
  const body: MeWaitlistEntry = { email };
  if (note.trim()) body.note = note;
  return body;
}
