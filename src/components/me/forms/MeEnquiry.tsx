"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { MeDoorFrame } from "@/components/me/account/MeDoorFrame";
import { MeField } from "@/components/me/account/MeField";
import { useMeAccount } from "@/components/me/app/MeAccount";
import { Button } from "@/components/shared/Button";
import { canGoBack, ErrorScreen } from "@/components/shared/SystemScreens";
import { ApiError } from "@/lib/api/client";
import {
  meFormsApi,
  ME_ENQUIRY_NAME_MAX,
  ME_ENQUIRY_NOTE_MAX,
  type MeEnquiry as MeEnquiryBody,
} from "@/lib/api/me/forms";
import { invalidFields } from "@/lib/api/me/validation";
import { cn } from "@/lib/utils";

/**
 * 60 ENQUIRY (`60 Enquiry Route`, drawn in `Nevo Form Slot Frame` as screen
 * "enquiry"): form and sent, bare as the frame draws them - the wordmark in
 * the corner and no nav (`MeDoorFrame`). Every word is the frame's, approved
 * (plan, "These strings are approved in the frames"). The body sentence names
 * twenty five because the frame does; it is not read from the tiers.
 *
 *  - `who` is always "learner" and the email starts as the account's own: the
 *    signed-in account's own kind, as every way in is inside the signed-in
 *    route (54's "More" card, 57's top-tier refusal). The frame draws no
 *    choice of who is asking. ME-K11 asks Teslim and Lydia to confirm.
 *  - WHAT IS NOT DRAWN SAYS NOTHING (the Hub, 5 Dec; on its Lydia list). Send
 *    is always pressable. A blank address, or one that is not the shape of
 *    one, is marked and focused and nothing is sent; a 422 marks and focuses
 *    the field it names. No line is written for either (ME-C1).
 *  - Anything else that stops the send - a 422 naming no field drawn here
 *    included, which is ours to fix - is board 28's error, reported. Try again
 *    sends what was typed; Go back returns to the form with every word in it.
 *  - Sent: the address it went from, and Back to wherever the learner was.
 */
export function MeEnquiry() {
  const account = useMeAccount();
  const router = useRouter();
  const [name, setName] = useState("");
  const [email, setEmail] = useState(account.email ?? "");
  const [note, setNote] = useState("");
  const [invalid, setInvalid] = useState<Field[]>([]);
  // Which field to move to: a new object on every press and every answer, so
  // the same field is moved to again, and typing - which only clears marks -
  // never moves anyone.
  const [moveTo, setMoveTo] = useState<{ field: Field } | null>(null);
  const [screen, setScreen] = useState<Screen>("form");
  const [sending, setSending] = useState(false);
  const inFlight = useRef(false);
  const [failure, setFailure] = useState<unknown>(undefined);
  const [sentTo, setSentTo] = useState("");
  const sentHeading = useRef<HTMLHeadingElement>(null);
  const nameRef = useRef<HTMLInputElement>(null);
  const emailRef = useRef<HTMLInputElement>(null);
  const noteRef = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    if (screen === "sent") sentHeading.current?.focus();
  }, [screen]);

  // After the render that draws the marks: a 422 on Try again comes back from
  // board 28, where the fields are not drawn yet.
  useEffect(() => {
    if (!moveTo) return;
    ({ name: nameRef, email: emailRef, note: noteRef })[moveTo.field].current?.focus();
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
    if (!EMAIL.test(address)) {
      mark(["email"]);
      return;
    }
    // A mark stays until its field changes or the server answers again.
    inFlight.current = true;
    setSending(true);
    try {
      await meFormsApi.enquire(enquiryBody(address, name, note));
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
      <div data-me-enquiry={screen} className="flex w-full flex-col items-center">
        {screen === "sent" ? (
          <>
            <span className="mb-6 flex size-14 flex-none items-center justify-center rounded-full bg-nevo-navy motion-safe:animate-nevo-pop">
              <svg aria-hidden="true" width="30" height="30" viewBox="0 0 24 24" fill="none">
                <path
                  d="M5 12.5l4.2 4.2L19 7"
                  className="stroke-nevo-cream"
                  strokeWidth="2.6"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              </svg>
            </span>
            <h1 ref={sentHeading} tabIndex={-1} className={HEAD}>
              Thank you, we have it
            </h1>
            <p className={LINE}>We will reply to {sentTo} directly.</p>
            <Button
              type="button"
              variant="ghost"
              size="md"
              className="mt-5 px-5 text-[15px] font-medium"
              onClick={() => {
                if (canGoBack(window.history.length)) router.back();
                else router.push(ME_HOME);
              }}
            >
              Back
            </Button>
          </>
        ) : (
          <form
            noValidate
            onSubmit={(e) => {
              e.preventDefault();
              void send();
            }}
            className="flex w-full flex-col items-center"
          >
            <h1 className={HEAD}>Tell us what you need</h1>
            <p className={LINE}>
              If you need more than twenty five lessons a month, or you teach a
              group, a centre or a school, tell us what you are working on and
              we will find a way.
            </p>
            <MeField
              ref={nameRef}
              label="Your name"
              name="name"
              autoComplete="name"
              maxLength={ME_ENQUIRY_NAME_MAX}
              value={name}
              invalid={invalid.includes("name")}
              onChange={(e) => {
                setName(e.target.value);
                clear("name");
              }}
              className="mt-3.5"
            />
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
            {/* The tall field: MeField's box, the label at the top (frame 60). */}
            <label
              className={cn(
                "mt-3.5 flex min-h-[124px] w-full max-w-[420px] cursor-text flex-col gap-0.5 rounded-[10px] border-[1.5px] bg-nevo-cream-elevated px-[18px] py-4 text-left transition-[border-color,box-shadow]",
                invalid.includes("note")
                  ? "border-nevo-violet ring-[3px] ring-nevo-violet/[0.28]"
                  : "border-nevo-navy/30 focus-within:border-nevo-navy focus-within:ring-[3px] focus-within:ring-nevo-navy/[0.18]",
              )}
            >
              <span className="text-xs font-medium tracking-[0.02em] text-nevo-violet-text">
                What are you working on?
              </span>
              <textarea
                ref={noteRef}
                name="note"
                rows={3}
                maxLength={ME_ENQUIRY_NOTE_MAX}
                value={note}
                aria-invalid={invalid.includes("note") || undefined}
                onChange={(e) => {
                  setNote(e.target.value);
                  clear("note");
                }}
                className="min-h-[68px] w-full flex-1 resize-none bg-transparent p-0 text-base text-nevo-near-black outline-none md:text-[17px] xl:text-lg"
              />
            </label>
            <Button type="submit" className="mt-[26px] w-full max-w-[420px] text-base">
              Send
            </Button>
            <p className="mt-4 max-w-[420px] text-sm leading-[1.6] text-nevo-near-black/66">
              We read every one of these and we reply ourselves.
            </p>
          </form>
        )}
      </div>
    </MeDoorFrame>
  );
}

type Screen = "form" | "sent" | "error";
type Field = "name" | "email" | "note";

/** The house's shape of an address, as every sign-in and invite form has it. */
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** Where Back goes when the enquiry was opened in a tab of its own. */
const ME_HOME = "/me/home";

/** The fields a 422 names that this form draws, in the server's order. */
function fieldsNamed(detail: unknown): Field[] {
  return invalidFields(detail).filter(
    (f): f is Field => f === "name" || f === "email" || f === "note",
  );
}

const HEAD =
  "text-[23px] font-semibold tracking-[-0.014em] text-nevo-near-black outline-none md:text-[27px]";

const LINE =
  "mt-3 max-w-[420px] text-[15px] leading-[1.62] text-pretty text-nevo-near-black/74 md:text-base";

/**
 * What goes to the server: always "learner" (ME-K11), the address trimmed, and
 * a name or note only when there is something in it.
 */
export function enquiryBody(
  email: string,
  name: string,
  note: string,
): MeEnquiryBody {
  const body: MeEnquiryBody = { email, who: "learner" };
  const trimmedName = name.trim();
  if (trimmedName) body.name = trimmedName;
  if (note.trim()) body.note = note;
  return body;
}
