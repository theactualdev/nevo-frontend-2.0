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
  ME_WAITLIST_NOTE_MAX,
  type MeEnquiry,
  type MeWaitlistEntry,
} from "@/lib/api/me/forms";
import { meTiersApi, topAllowance, type MeTiers } from "@/lib/api/me/tiers";
import { invalidFields } from "@/lib/api/me/validation";
import { countWords } from "@/lib/countWords";
import { cn } from "@/lib/utils";

/**
 * NEVO FORM SLOT FRAME: the one component design draws both of /me's forms
 * that talk to a person in. It takes `screen` - 59 Waitlist ("waitlist") or 60
 * Enquiry ("enquiry") - and draws its `state`, form or sent. Each screen's
 * words and fields are data (`SCREENS`); the drawing, the checks and the send
 * are this file's, once, so the two cannot fork (design, waitlist/README.md:
 * "Built as a standalone page, the waitlist forks from the enquiry route the
 * moment either one is touched"). The state is the component's own: the send
 * moves it, which no route can know.
 *
 * Every word is the frames', approved and verbatim (waitlist/README.md, "The
 * copy, ruled and final"; frame 60's notes). Bare as both frames draw them:
 * the wordmark in the corner and no nav (`MeDoorFrame`).
 *
 * The undrawn states, as the Hub ruled them for both (5 Dec; on its Lydia list):
 *  - The button is always pressable. A blank address, or one that is not the
 *    shape of one, is marked and focused and nothing is sent; a 422 marks and
 *    focuses the field it names. No line is written for either (ME-C1).
 *  - Anything else that stops the send - a 422 naming no field drawn here
 *    included, which is ours to fix - is board 28's error, reported. Try
 *    again sends what was typed; Go back returns to the form with every word
 *    in it.
 *  - Sent: the address the person typed (never the frames' example), and Back.
 *
 * Inks at the 6 Dec contrast floor (Lydia; design HANDOVER-2026-12-06.md
 * section 4), as the frame draws them: lines near-black 0.74, the foot 0.68.
 *
 * Every waitlist send emails the team: nothing automated may submit it.
 */
export function FormSlot({ screen }: { screen: FormSlotScreen }) {
  return screen === "enquiry" ? <AccountEnquiry /> : <Slot screen="waitlist" email="" />;
}

/**
 * The enquiry is inside the signed-in route, so its address starts as the
 * account's own. The waitlist is public and outside /me: it never reaches for
 * an account, which is why the read is here and not in `Slot`.
 *
 * Its line names the server's top allowance, spelled the frame's way ("twenty
 * five"; Lydia, M16, 8 Dec), so the screen waits for the tiers before it draws:
 * a line landing after the form would push the fields down under the
 * learner's finger. A read that fails draws the form without the line (rule
 * 5) - the way to reach us stays open.
 */
function AccountEnquiry() {
  const account = useMeAccount();
  const [line, setLine] = useState<string | null | undefined>(undefined);
  useEffect(() => {
    let live = true;
    meTiersApi.tiers().then(
      (tiers) => {
        if (live) setLine(enquiryLine(tiers));
      },
      () => {
        if (live) setLine(null);
      },
    );
    return () => {
      live = false;
    };
  }, []);
  if (line === undefined) return null;
  return <Slot screen="enquiry" email={account.email ?? ""} line={line} />;
}

/** Frame 60's line, over the server's top allowance; null when it has no spelling. */
export function enquiryLine(tiers: MeTiers): string | null {
  const top = countWords(topAllowance(tiers));
  return top
    ? `If you need more than ${top} lessons a month, or you teach a group, a centre or a school, tell us what you are working on and we will find a way.`
    : null;
}

export type FormSlotScreen = "waitlist" | "enquiry";

type Field = "name" | "email" | "note";
type Values = Record<Field, string>;
type State = "form" | "sent" | "error";

interface SlotField {
  field: Field;
  label: string;
  /** The tall box with the label at the top (frame 60's third field). */
  tall?: boolean;
  email?: boolean;
  /** For a line field; the tall box sets none. */
  autoComplete?: string;
  maxLength?: number;
}

interface SlotScreen {
  head: string;
  /** The line under the heading. The enquiry's is the server's (`enquiryLine`). */
  line?: string;
  /** The second line, where the frame draws one. */
  line2?: string;
  fields: SlotField[];
  button: string;
  foot: string;
  sentHead: string;
  sentLine: (address: string) => string;
  /** The send, with the address already trimmed and checked. */
  send: (values: Values) => Promise<unknown>;
  /** Where Back on the sent state goes. */
  back: (router: ReturnType<typeof useRouter>) => void;
}

const EMAIL: SlotField = { field: "email", label: "Your email", email: true, autoComplete: "email" };

const SCREENS: Record<FormSlotScreen, SlotScreen> = {
  waitlist: {
    head: "Join the waitlist",
    line: "Nevo opens to individual learners soon, and we will write to you the moment it does.",
    line2: "Tell us what you are studying if you like, so we know what to have ready.",
    fields: [
      EMAIL,
      {
        field: "note",
        label: "What are you studying? (optional)",
        autoComplete: "off",
        maxLength: ME_WAITLIST_NOTE_MAX,
      },
    ],
    button: "Join the waitlist",
    foot: "We will only write to you about this.",
    sentHead: "You are on the list",
    sentLine: (address) => `We will write to ${address} as soon as Nevo opens.`,
    send: (v) => meFormsApi.joinWaitlist(waitlistBody(v.email, v.note)),
    back: (router) => {
      if (cameFromOurSite(document.referrer, window.location.origin, window.history.length)) {
        router.back();
      } else {
        router.push(LANDING);
      }
    },
  },
  enquiry: {
    head: "Tell us what you need",
    fields: [
      { field: "name", label: "Your name", autoComplete: "name", maxLength: ME_ENQUIRY_NAME_MAX },
      EMAIL,
      {
        field: "note",
        label: "What are you working on?",
        tall: true,
        maxLength: ME_ENQUIRY_NOTE_MAX,
      },
    ],
    button: "Send",
    foot: "We read every one of these and we reply ourselves.",
    sentHead: "Thank you, we have it",
    sentLine: (address) => `We will reply to ${address} directly.`,
    send: (v) => meFormsApi.enquire(enquiryBody(v.email, v.name, v.note)),
    back: (router) => {
      if (canGoBack(window.history.length)) router.back();
      else router.push(ME_HOME);
    },
  },
};

const HEAD =
  "text-[23px] font-semibold tracking-[-0.014em] text-nevo-near-black outline-none md:text-[27px]";
const LINE =
  "mt-3 max-w-[420px] text-[15px] leading-[1.62] text-pretty text-nevo-near-black/74 md:text-base";
const FOOT = "mt-4 max-w-[420px] text-sm leading-[1.6] text-nevo-near-black/68";

/** The house's shape of an address, as every sign-in and invite form has it. */
const EMAIL_SHAPE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function Slot({
  screen,
  email: startEmail,
  line: drawnLine,
}: {
  screen: FormSlotScreen;
  email: string;
  /** Overrides the screen's line; null draws none. */
  line?: string | null;
}) {
  const words = SCREENS[screen];
  const line = drawnLine === undefined ? (words.line ?? null) : drawnLine;
  const router = useRouter();
  const [values, setValues] = useState<Values>({ name: "", email: startEmail, note: "" });
  const [invalid, setInvalid] = useState<Field[]>([]);
  // Which field to move to: a new object on every press and every answer, so
  // the same field is moved to again, and typing - which only clears marks -
  // never moves anyone.
  const [moveTo, setMoveTo] = useState<{ field: Field } | null>(null);
  const [state, setState] = useState<State>("form");
  const [sending, setSending] = useState(false);
  const inFlight = useRef(false);
  const [failure, setFailure] = useState<unknown>(undefined);
  const [sentTo, setSentTo] = useState("");
  const nodes = useRef<Partial<Record<Field, HTMLInputElement | HTMLTextAreaElement | null>>>({});

  // After the render that draws the marks: a 422 on Try again comes back from
  // board 28, where the fields are not drawn yet.
  useEffect(() => {
    if (moveTo) nodes.current[moveTo.field]?.focus();
  }, [moveTo]);

  const mark = (fields: Field[]) => {
    setInvalid(fields);
    setMoveTo({ field: fields[0] });
  };
  const change = (field: Field, value: string) => {
    setValues((v) => ({ ...v, [field]: value }));
    setInvalid((f) => (f.includes(field) ? f.filter((x) => x !== field) : f));
  };

  const send = async () => {
    if (inFlight.current) return;
    const address = values.email.trim();
    if (!EMAIL_SHAPE.test(address)) {
      mark(["email"]);
      return;
    }
    // A mark stays until its field changes or the server answers again.
    inFlight.current = true;
    setSending(true);
    try {
      await words.send({ ...values, email: address });
      setSentTo(address);
      setState("sent");
    } catch (cause) {
      const named =
        cause instanceof ApiError && cause.status === 422
          ? invalidFields(cause.detail).filter((f): f is Field =>
              words.fields.some((d) => d.field === f),
            )
          : [];
      if (named.length) {
        mark(named);
        setState("form");
      } else {
        setFailure(cause);
        setState("error");
      }
    } finally {
      inFlight.current = false;
      setSending(false);
    }
  };

  if (state === "error") {
    return (
      <ErrorScreen
        error={failure}
        retrying={sending}
        retry={() => void send()}
        onBack={() => setState("form")}
      />
    );
  }

  return (
    <MeDoorFrame>
      <div {...{ [`data-me-${screen}`]: state }} className="flex w-full flex-col items-center">
        {state === "sent" ? (
          <Sent
            heading={words.sentHead}
            line={words.sentLine(sentTo)}
            onBack={() => words.back(router)}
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
            <h1 className={HEAD}>{words.head}</h1>
            {line && <p className={LINE}>{line}</p>}
            {words.line2 && <p className={cn(LINE, "mt-[9px]")}>{words.line2}</p>}
            {words.fields.map((d) =>
              d.tall ? (
                <label
                  key={d.field}
                  className={cn(
                    "mt-3.5 flex min-h-[124px] w-full max-w-[420px] cursor-text flex-col gap-0.5 rounded-[10px] border-[1.5px] bg-nevo-cream-elevated px-[18px] py-4 text-left transition-[border-color,box-shadow]",
                    invalid.includes(d.field)
                      ? "border-nevo-violet ring-[3px] ring-nevo-violet/[0.28]"
                      : "border-nevo-navy/30 focus-within:border-nevo-navy focus-within:ring-[3px] focus-within:ring-nevo-navy/[0.18]",
                  )}
                >
                  <span className="text-xs font-medium tracking-[0.02em] text-nevo-violet-text">
                    {d.label}
                  </span>
                  <textarea
                    ref={(node) => {
                      nodes.current[d.field] = node;
                    }}
                    name={d.field}
                    rows={3}
                    maxLength={d.maxLength}
                    value={values[d.field]}
                    aria-invalid={invalid.includes(d.field) || undefined}
                    onChange={(e) => change(d.field, e.target.value)}
                    className="min-h-[68px] w-full flex-1 resize-none bg-transparent p-0 text-base text-nevo-near-black outline-none md:text-[17px] xl:text-lg"
                  />
                </label>
              ) : (
                <MeField
                  key={d.field}
                  ref={(node) => {
                    nodes.current[d.field] = node;
                  }}
                  label={d.label}
                  name={d.field}
                  type={d.email ? "email" : undefined}
                  inputMode={d.email ? "email" : undefined}
                  autoComplete={d.autoComplete}
                  maxLength={d.maxLength}
                  value={values[d.field]}
                  invalid={invalid.includes(d.field)}
                  onChange={(e) => change(d.field, e.target.value)}
                  className="mt-3.5"
                />
              ),
            )}
            <Button type="submit" className="mt-[26px] w-full max-w-[420px] text-base">
              {words.button}
            </Button>
            <p className={FOOT}>{words.foot}</p>
          </form>
        )}
      </div>
    </MeDoorFrame>
  );
}

/**
 * Sent, as the frame draws it for both screens: the navy circle with a cream
 * check, one gentle scale-in (the frame's own nevoPop, `animate-nevo-scale-in`,
 * never the PIN screen's bounce), the heading, one line, and a ghost Back.
 * Focus moves to the heading when it appears, so a screen reader hears that
 * the form went.
 */
function Sent({ heading, line, onBack }: { heading: string; line: string; onBack: () => void }) {
  const head = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    head.current?.focus();
  }, []);

  return (
    <>
      <span
        data-form-slot-mark
        className="mb-6 flex size-14 flex-none items-center justify-center rounded-full bg-nevo-navy motion-safe:animate-nevo-scale-in"
      >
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
      <h1 ref={head} tabIndex={-1} className={HEAD}>
        {heading}
      </h1>
      <p className={LINE}>{line}</p>
      <Button
        type="button"
        variant="ghost"
        size="md"
        className="mt-5 px-5 text-[15px] font-medium"
        onClick={onBack}
      >
        Back
      </Button>
    </>
  );
}

/** Where the enquiry's Back goes when it was opened in a tab of its own. */
const ME_HOME = "/me/home";

/** Where the waitlist's Back goes when the visitor did not come from a page of ours. */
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

/** The waitlist's send: the address trimmed, and a note only when there is something in it. */
export function waitlistBody(email: string, note: string): MeWaitlistEntry {
  const body: MeWaitlistEntry = { email };
  if (note.trim()) body.note = note;
  return body;
}

/**
 * The enquiry's send: always "learner" (ME-K11: every way in is inside the
 * signed-in route, and the frame draws no choice of who is asking), the
 * address trimmed, and a name or note only when there is something in it.
 */
export function enquiryBody(email: string, name: string, note: string): MeEnquiry {
  const body: MeEnquiry = { email, who: "learner" };
  const trimmedName = name.trim();
  if (trimmedName) body.name = trimmedName;
  if (note.trim()) body.note = note;
  return body;
}
