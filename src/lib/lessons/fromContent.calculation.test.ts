import { describe, expect, it } from "vitest";
import { calculationFromVariant, lessonFromContent } from "./fromContent";
import { isStoredAnswer } from "./storedAnswer";
import { ADD_FIFTHS, ADDING_FRACTIONS } from "@/lib/mocks/adding-fractions";
import type {
  LessonDetailResponse,
  LessonSegment as ContentSegment,
} from "@/lib/api/lessons";
import type { CalculationVariant } from "@/lib/api/variants";

/**
 * The co-construction solver's content, from SCRUM-177's payload.
 *
 * Every fixture here is shaped exactly like the deployed `CalculationVariant`
 * and `CalculationStep` (spec, 7 Oct): `input`, `targets` and `assembles` on
 * each step, `expression`, `conceptId` and `scaffold` on the variant. Nobody
 * can sign in to check a generated lesson actually carries them, so these are
 * the spec's shape and nothing more - backend is asked to confirm.
 *
 * The defects these exist to stop are specific: the variant's answer spread
 * across every step ("5" for all three steps of `5x - 4 = 2x + 11`), a number
 * read out of a fraction, and a drawing made from numbers that mean something
 * else.
 */

const segment = (over: Partial<ContentSegment> = {}): ContentSegment =>
  ({
    id: "seg-1",
    segmentKey: "s1",
    contentType: "calculation",
    sequenceOrder: 1,
    title: "Solving linear equations",
    body: "We move the letters to one side.",
    availableModalities: ["text"],
    comprehensionCheckpoints: [],
    textVariant: null,
    visualVariant: null,
    audioVariant: null,
    interactiveVariant: null,
    calculationVariant: null,
    needsReview: false,
    reviewReasons: [],
    ...over,
  }) as unknown as ContentSegment;

const step = (over: Record<string, unknown> = {}) =>
  ({
    stepId: "st-1",
    stepNumber: 1,
    prompt: "Subtract 2x from both sides. What is on the left?",
    expectedInput: "text",
    input: "number",
    hint: "Take 2x off each side.",
    confirmationText: "That is it.",
    visualUpdate: "left side changes",
    assembles: "? = 11",
    equationState: "3x - 4 = 11",
    answer: "3x - 4",
    targets: [],
    options: [],
    unit: null,
    narrationAudio: null,
    ...over,
  }) as unknown as never;

/** The JSS3 maths variant backend described, in SCRUM-177's shape. */
const algebra = (over: Record<string, unknown> = {}) =>
  ({
    type: "co_construction",
    conceptId: null,
    fullEquation: "x = 5",
    expression: "5x - 4 = 2x + 11",
    answer: "5",
    completionStatement: "You solved for x.",
    scaffold: null,
    manipulative: null,
    steps: [
      step(),
      step({
        stepId: "st-2",
        stepNumber: 2,
        prompt: "Add 4 to both sides. What is on the left?",
        answer: "3x",
        assembles: "? = 15",
        equationState: "3x = 15",
      }),
      step({
        stepId: "st-3",
        stepNumber: 3,
        prompt: "Divide both sides by 3. What is x?",
        expectedInput: "numeric",
        answer: 5,
        assembles: "x = ?",
        equationState: "x = 5",
      }),
    ],
    ...over,
  }) as unknown as CalculationVariant;

const lesson = (seg: ContentSegment): LessonDetailResponse =>
  ({
    id: "l-1",
    title: "Solving Linear Equations",
    status: "completed",
    sourceType: "pdf",
    segmentCount: 1,
    reviewSegmentCount: 0,
    createdAt: "2026-09-16T09:00:00Z",
    confirmationSummary: null,
    segments: [seg],
    modules: [],
  }) as unknown as LessonDetailResponse;

/** A section the engine chose as co-construction (S35), carrying `variant`. */
const segmentOf = (variant: CalculationVariant) => {
  const built = lessonFromContent(
    lesson(segment({ mechanism: "co_construction", calculationVariant: variant })),
  );
  if (!built) throw new Error("the adapter refused the whole lesson");
  return built.segments[0];
};

const calcOf = (variant: CalculationVariant) =>
  segmentOf(variant).calculation;

describe("a calculation from the payload", () => {
  it("gives every step ITS OWN stored answers, never the whole problem's", () => {
    const calc = calcOf(algebra());

    // The defect this exists to stop: "5" on all three.
    expect(
      calc?.steps.map((s) => (s.input === "number" ? s.accepted : null)),
    ).toEqual([["3x - 4"], ["3x"], ["5"]]);
  });

  it("keeps the whole problem's answer for the solved calculation, on no step", () => {
    // What the solved calculation is written to the server as - the problem
    // it keys on the segment is answered with it. Never shown.
    expect(calcOf(algebra())?.answer).toBe("5");
    expect(calcOf(algebra({ answer: 12 }))?.answer).toBe(12);
    for (const answer of [null, undefined, "", "  "]) {
      expect(calcOf(algebra({ answer })), String(answer)).not.toHaveProperty(
        "answer",
      );
    }
  });

  it("takes the stored answer alone, never a step's targets", () => {
    const calc = calcOf(
      algebra({ steps: [step({ answer: "x + 1", targets: ["1 + x", 1.5] })] }),
    );

    expect(calc?.steps[0]).toMatchObject({ accepted: ["x + 1"] });
  });

  /*
   * Lydia, 17 Oct: "0.5" for "1/2" marked wrong is demo-fatal. Every form
   * backend stored arrives in `acceptedAnswers` (SCRUM-185) and is matched,
   * never worked out - and `targets` still are not answers beside it.
   */
  it("accepts on a number step every form backend stores in acceptedAnswers", () => {
    const calc = calcOf(
      algebra({
        steps: [
          step({
            expectedInput: "numeric",
            answer: "1/2",
            acceptedAnswers: [" 0.5 ", "50%", "1/2", "", 0.5],
            targets: ["0.25"],
          }),
        ],
      }),
    );
    const first = calc?.steps[0];
    if (first?.input !== "number") throw new Error("not a number step");

    // The answer first, each form once, trimmed, the empty one dropped.
    expect(first.accepted).toEqual(["1/2", "0.5", "50%"]);
    expect(isStoredAnswer("0.5", first.accepted)).toBe(true);
    expect(isStoredAnswer("50%", first.accepted)).toBe(true);
    // A target is still never a right answer.
    expect(isStoredAnswer("0.25", first.accepted)).toBe(false);
    // Matched, not evaluated: a form nobody stored stays wrong.
    expect(isStoredAnswer("2/4", first.accepted)).toBe(false);
  });

  it("keeps a choice to its one answer, whatever its acceptedAnswers name", () => {
    // Nothing upstream keeps a choice step's list off its other options; read
    // there it would make a second option right, the `targets` defect.
    const calc = calcOf(
      algebra({
        steps: [
          step({
            input: "choice",
            expectedInput: "selection",
            answer: "1/2",
            acceptedAnswers: ["2/4"],
            options: [
              { value: "1/2", label: "1/2" },
              { value: "2/4", label: "2/4" },
            ],
          }),
        ],
      }),
    );

    expect(calc?.steps[0]).toMatchObject({
      input: "choice",
      accepted: ["1/2"],
    });
  });

  it("still refuses a number step with no answer, whatever its list holds", () => {
    const calc = calcOf(
      algebra({
        steps: [step({ answer: null, acceptedAnswers: ["0.5"] })],
      }),
    );

    expect(calc).toBeUndefined();
  });

  it("marks one option right where backend fills targets with them all", () => {
    // A step stored without targets arrives with every option's value in
    // them (`_validated_calculation_variant`). Read as answers, all were right.
    const calc = calcOf(
      algebra({
        steps: [
          step({
            input: "choice",
            expectedInput: "selection",
            answer: "4",
            targets: ["1 and 2", "4"],
            options: [
              { value: "1 and 2", label: "1 and 2" },
              { value: "4", label: "4" },
            ],
          }),
        ],
      }),
    );

    expect(calc?.steps[0]).toMatchObject({ input: "choice", accepted: ["4"] });
  });

  it("opens the Interactive channel, tagged as the payload tags it", () => {
    const built = segmentOf(algebra());

    expect(built.modalities).toContain("interactive");
    // Both halves, because the player gates on both.
    expect(built.calculationVariant).toBe("co_construction");
    expect(built.calculation).toBeDefined();
  });

  it("carries each step's assembling equation and where it leaves it", () => {
    const calc = calcOf(algebra());

    expect(calc?.expression).toBe("5x - 4 = 2x + 11");
    expect(calc?.steps.map((s) => [s.assembles, s.equationState])).toEqual([
      ["? = 11", "3x - 4 = 11"],
      ["? = 15", "3x = 15"],
      ["x = ?", "x = 5"],
    ]);
  });

  it("gives an expression the device keyboard and a number the Nevo pad", () => {
    const calc = calcOf(algebra());

    expect(
      calc?.steps.map((s) => (s.input === "number" ? s.entry : null)),
    ).toEqual(["text", "text", "numeric"]);
  });

  it("carries the concept and a step's narration where the payload has them", () => {
    const calc = calcOf(
      algebra({
        conceptId: "c-1",
        steps: [
          step({
            narrationAudio: {
              audioUrl: "https://cdn.example/s1.mp3",
              storagePath: "audio/s1.mp3",
            },
          }),
        ],
      }),
    );

    expect(calc?.conceptId).toBe("c-1");
    expect(calc?.steps[0].narration).toEqual({
      src: "https://cdn.example/s1.mp3",
      storagePath: "audio/s1.mp3",
    });
  });

  it("builds a choice whose stored answer is one of its options", () => {
    const calc = calcOf(
      algebra({
        steps: [
          step({
            input: "choice",
            expectedInput: "selection",
            answer: "b",
            options: [
              { value: "a", label: "Take 2x off" },
              { value: "b", label: "Add 4" },
            ],
          }),
        ],
      }),
    );

    expect(calc?.steps[0]).toMatchObject({
      input: "choice",
      options: [
        { value: "a", label: "Take 2x off" },
        { value: "b", label: "Add 4" },
      ],
      accepted: ["b"],
      confirm: "That is it.",
    });
  });

  it("refuses a choice whose only right option is named by a target", () => {
    const calc = calcOf(
      algebra({
        steps: [
          step({
            input: "choice",
            answer: null,
            targets: ["b"],
            options: [
              { value: "a", label: "First" },
              { value: "b", label: "Second" },
            ],
          }),
        ],
      }),
    );

    // No stored answer names an option, so nobody can be right: the
    // variant is refused and the segment stays text.
    expect(calc).toBeUndefined();
  });

  /*
   * 8c4ccef: a step's approved `parts`, which Slower shows one at a time. As
   * sent and in order - the server keeps back any a teacher has not approved -
   * trimmed, blanks dropped, eight at most; absent where there are none.
   */
  it("keeps a step's approved parts, in order, and none where it has none", () => {
    const calc = calculationFromVariant(
      algebra({
        steps: [
          step({ parts: ["  Take 2x away.  ", "", "From both sides.", 7] }),
          step({ stepId: "st-2", stepNumber: 2, prompt: "Add 4.", answer: "3x" }),
        ],
      }),
    );

    expect(calc?.steps[0].parts).toEqual(["Take 2x away.", "From both sides."]);
    expect(calc?.steps[1]).not.toHaveProperty("parts");
  });

  it("keeps eight parts at most", () => {
    const calc = calculationFromVariant(
      algebra({
        steps: [step({ parts: Array.from({ length: 10 }, (_, i) => `Part ${i + 1}.`) })],
      }),
    );

    expect(calc?.steps[0].parts).toHaveLength(8);
    expect(calc?.steps[0].parts?.[7]).toBe("Part 8.");
  });

  /*
   * 8c67353: the idea behind a step (`conceptExplanation`), which More support
   * shows. A child's read carries it only once a teacher approved the step's
   * support; trimmed, and absent where it is missing, null or blank.
   */
  it("keeps a step's concept explanation, and none where it has none", () => {
    const calc = calculationFromVariant(
      algebra({
        steps: [
          step({ conceptExplanation: "  Both sides stay balanced.  " }),
          step({ stepId: "st-2", stepNumber: 2, prompt: "Add 4.", answer: "3x", conceptExplanation: "   " }),
          step({ stepId: "st-3", stepNumber: 3, prompt: "Add 5.", answer: "4x", conceptExplanation: null }),
        ],
      }),
    );

    expect(calc?.steps[0].explanation).toBe("Both sides stay balanced.");
    expect(calc?.steps[1]).not.toHaveProperty("explanation");
    expect(calc?.steps[2]).not.toHaveProperty("explanation");
  });

  /*
   * 8c67353: a step's answerable mini-steps, which Fewer steps asks one at a
   * time. All or none: a choice or a number, each with its `questionId`, a
   * prompt and an answer. A tap (no frame draws one for a mini-step) or free
   * text (no field for it here) leaves the step with none.
   */
  describe("a step's mini-steps", () => {
    const CHOICE = {
      id: "m1",
      questionId: "mini-aaa",
      prompt: "  Which side has the 2x?  ",
      input: "choice",
      answer: "left",
      options: [
        { value: "left", label: "The left" },
        { value: "right", label: "The right" },
      ],
      acceptedAnswers: [],
    };
    const NUMBER = {
      id: "m2",
      questionId: "mini-bbb",
      prompt: "What is 15 - 4?",
      input: "number",
      answer: 11,
      acceptedAnswers: ["11.0", 11],
    };
    const built = (miniSteps: unknown) =>
      calculationFromVariant(algebra({ steps: [step({ miniSteps })] }))?.steps[0];

    it("keeps choices and numbers, in order, with what each goes up as", () => {
      expect(built([CHOICE, NUMBER])?.miniSteps).toEqual([
        {
          id: "m1",
          questionId: "mini-aaa",
          prompt: "Which side has the 2x?",
          input: "choice",
          options: [
            { value: "left", label: "The left" },
            { value: "right", label: "The right" },
          ],
          accepted: ["left"],
        },
        {
          id: "m2",
          questionId: "mini-bbb",
          prompt: "What is 15 - 4?",
          input: "number",
          accepted: ["11", "11.0"],
        },
      ]);
    });

    it.each([
      ["a tap", { ...NUMBER, input: "tap", answer: 3 }],
      ["free text", { ...NUMBER, input: "text", answer: "x" }],
      ["no questionId (a teacher's read)", { ...NUMBER, questionId: null }],
      ["no prompt", { ...NUMBER, prompt: "  " }],
      ["no answer", { ...NUMBER, answer: "" }],
      ["a choice whose answer is none of its options", { ...CHOICE, answer: "middle" }],
      ["a choice with one option", { ...CHOICE, options: [CHOICE.options[0]] }],
    ])("gives the step none when one is %s", (_, bad) => {
      expect(built([CHOICE, bad])).not.toHaveProperty("miniSteps");
    });

    it("gives none where the step has none, and eight at most", () => {
      expect(built(undefined)).not.toHaveProperty("miniSteps");
      expect(built([])).not.toHaveProperty("miniSteps");
      const ten = Array.from({ length: 10 }, (_, i) => ({
        ...NUMBER,
        id: `m${i}`,
        questionId: `mini-${i}`,
      }));
      expect(built(ten)?.miniSteps).toHaveLength(8);
    });
  });

  it("builds the signed-out walkthrough's calculation through this same path", () => {
    const calc = ADDING_FRACTIONS.segments.find((s) => s.calculation)?.calculation;

    expect(calc).toEqual(calculationFromVariant(ADD_FIFTHS));
    expect(calc?.steps.map((s) => s.input)).toEqual(["choice", "choice", "number"]);
    expect(calc?.scaffold?.kind).toBe("bar");
    // Its result row is written down and revealed by its last step.
    expect(calc?.steps[2].highlights).toContainEqual({
      target: "3/5",
      role: "result",
    });
  });

  it("carries the solved equation apart from the problem, never in its place", () => {
    // B101: `fullEquation` is the complete solved equation, for the end.
    expect(calcOf(algebra({ fullEquation: "x = 5" }))).toMatchObject({
      expression: "5x - 4 = 2x + 11",
      fullEquation: "x = 5",
    });
    // A problem with no notation shows none - not the answer.
    expect(
      calcOf(algebra({ expression: undefined, fullEquation: "x = 5" })),
    ).toMatchObject({ expression: "", fullEquation: "x = 5" });
  });

  it("shows no problem that is only the solved equation, as backend stands it in", () => {
    // Backend sends `expression or fullEquation`: a lesson stored without
    // notation arrives with the two the same, the answer in both (B127).
    expect(
      calcOf(algebra({ expression: "x = 5", fullEquation: "x = 5" })),
    ).toMatchObject({ expression: "", fullEquation: "x = 5" });
    expect(
      calcOf(algebra({ expression: " x = 5 ", fullEquation: "x = 5" })),
    ).toMatchObject({ expression: "" });
    // Two that differ are the problem and its solution, carried as given.
    expect(calcOf(algebra())).toMatchObject({
      expression: "5x - 4 = 2x + 11",
      fullEquation: "x = 5",
    });
  });

  it("carries each step's highlights, a role left out reading as active", () => {
    const calc = calcOf(
      algebra({
        steps: [
          step({
            highlights: [
              { target: " 3x " },
              { target: "11", role: "source" },
              { target: "x = 5", role: "result" },
            ],
          }),
        ],
      }),
    );

    expect(calc?.steps[0].highlights).toEqual([
      { target: "3x", role: "active" },
      { target: "11", role: "source" },
      { target: "x = 5", role: "result" },
    ]);
  });

  it("drops a highlight that names nothing or plays a role the spec does not name", () => {
    const calc = calcOf(
      algebra({
        steps: [
          step({
            highlights: [{ target: "  " }, { target: "3x", role: "glow" }],
          }),
          step({ stepId: "st-2", highlights: undefined }),
        ],
      }),
    );

    expect(calc?.steps.map((s) => s.highlights)).toEqual([[], []]);
  });

  it("carries a step's equation tokens, its result kept back as the payload says (B109, B127)", () => {
    const calc = calcOf(
      algebra({
        steps: [
          step({
            resultTargetId: "t-left",
            equationTokens: [
              { id: "t-left", text: "3x - 4" },
              { id: "t-eq", text: " = " },
              { id: "t-right", text: "11", hiddenUntilAccepted: true },
            ],
          }),
        ],
      }),
    );

    expect(calc?.steps[0].tokens).toEqual([
      // Hidden because it is the step's result, flagged or not.
      { id: "t-left", text: "3x - 4", hidden: true },
      { id: "t-eq", text: "=", hidden: false },
      { id: "t-right", text: "11", hidden: true },
    ]);
    expect(calc?.byId).toBe(true);
  });

  it("draws the flat string where a step's tokens cannot all be named", () => {
    const calc = calcOf(
      algebra({
        steps: [
          step({ equationTokens: [{ id: "a", text: "3x" }, { id: " ", text: "=" }] }),
          step({ stepId: "st-2", equationTokens: [] }),
        ],
      }),
    );

    expect(calc?.steps.map((s) => s.tokens)).toEqual([undefined, undefined]);
  });

  it("matches by words only on a lesson written before ids (B109)", () => {
    // Nothing in the fixture carries an id: the fallback is the old lesson's.
    expect(calcOf(algebra())).not.toHaveProperty("byId");
    expect(calcOf(algebra({ steps: [step({ resultTargetId: "r1" })] }))?.byId).toBe(
      true,
    );
    expect(
      calcOf(
        algebra({ scaffold: { kind: "bar", parts: 4, marks: [1], markIds: ["m1"] } }),
      )?.byId,
    ).toBe(true);
  });

  it("gives a typed step the pad keys it names, once each (B108)", () => {
    const keysOf = (requiredCharacters: unknown) => {
      const s = calcOf(algebra({ steps: [step({ requiredCharacters })] }))?.steps[0];
      return s?.input === "number" ? s.keys : "not a number step";
    };

    expect(keysOf(["x", " + ", "x", ""])).toEqual(["x", "+"]);
    // Empty is the standard pad, and is said.
    expect(keysOf([])).toEqual([]);
    // A lesson stored before the field says nothing either way.
    expect(keysOf(undefined)).toBeUndefined();
  });
});

describe("a calculation this app cannot honestly draw or mark", () => {
  it("refuses a step that names no input, rather than guessing one", () => {
    // Content stored before SCRUM-177 has `expectedInput` and no `input`.
    // What kind of answer it is does not say what the child does to give it.
    const built = segmentOf(algebra({ steps: [step({ input: undefined })] }));

    expect(built.calculation).toBeUndefined();
    expect(built.modalities).not.toContain("interactive");
  });

  it("refuses the WHOLE variant when one step has nothing stored", () => {
    const built = segmentOf(
      algebra({
        steps: [step(), step({ stepId: "st-2", answer: null, targets: [] })],
      }),
    );

    // Half a solve walks a child into a locked door two steps in.
    expect(built.calculation).toBeUndefined();
    expect(built.calculationVariant).toBeUndefined();
    expect(built.modalities).not.toContain("interactive");
    // And the segment is still a lesson.
    expect(built.text?.body.default).toContain("letters");
  });

  it("refuses a choice with fewer than two options", () => {
    expect(
      calcOf(
        algebra({
          steps: [
            step({
              input: "choice",
              answer: "a",
              options: [{ value: "a", label: "Only one" }],
            }),
          ],
        }),
      ),
    ).toBeUndefined();
  });

  it("refuses a choice whose stored answers name none of its options", () => {
    expect(
      calcOf(
        algebra({
          steps: [
            step({
              input: "choice",
              answer: "z",
              targets: ["y"],
              options: [
                { value: "a", label: "First" },
                { value: "b", label: "Second" },
              ],
            }),
          ],
        }),
      ),
    ).toBeUndefined();
  });

  it("refuses an empty variant", () => {
    expect(calcOf(algebra({ steps: [] }))).toBeUndefined();
  });
});

describe("a tap step and what it builds on", () => {
  /**
   * §4: *"Backend supplies structure: kind, parts, rows. You render the
   * manipulative. Do not substitute a static scaffold image, because the
   * interaction is the mechanism."* Only `fraction_bar` has a frame (17b).
   */
  const quarters = (over: Record<string, unknown> = {}) =>
    algebra({
      expression: "1/4 + 2/4",
      manipulative: { kind: "fraction_bar", parts: 4, rows: 1, labels: [] },
      steps: [
        step({
          stepId: "d-1",
          prompt: "Build the total.",
          expectedInput: "drag",
          input: "tap",
          answer: "3/4",
          tapCount: 3,
          assembles: "1/4 + 2/4 = ?",
          equationState: "1/4 + 2/4 = 3/4",
        }),
      ],
      ...over,
    });

  it("builds the step's tapCount of pieces on the bar", () => {
    const calc = calcOf(quarters());

    expect(calc?.manipulative).toEqual({
      kind: "fraction_bar",
      parts: 4,
      pieceLabels: [],
    });
    expect(calc?.steps[0]).toMatchObject({ input: "tap", target: 3 });
  });

  it("takes the count from tapCount, never from the answer", () => {
    // B102. The answer says what the total is, not how many taps build it.
    const calc = calcOf(
      quarters({
        steps: [step({ input: "tap", answer: "2", targets: [2], tapCount: 3 })],
      }),
    );

    expect(calc?.steps[0]).toMatchObject({ input: "tap", target: 3 });
  });

  it("refuses a tap step with no tapCount, whatever its answer says", () => {
    /*
     * Rule 3, and B102. A count read out of "3" or "3/4" would be this app
     * deciding how many pieces the answer means.
     */
    for (const answer of ["3", "3/4"]) {
      expect(
        calcOf(quarters({ steps: [step({ input: "tap", answer })] })),
        answer,
      ).toBeUndefined();
    }
  });

  /*
   * WHAT A FINISHED BUILD IS WRITTEN TO THE SERVER AS (Lydia, 17 Oct: the
   * engine reads calculation errors from marked answers). The server marks a
   * step against its stored answer, so a build goes up as that answer only
   * where the answer IS the count built - in its own type, because a step
   * with options is matched as text and 3 is not "3" there.
   */
  it("writes a build as its stored answer where that answer is the count built", () => {
    const counted = (answer: unknown) =>
      calcOf(
        quarters({ steps: [step({ input: "tap", answer, tapCount: 3 })] }),
      )?.steps[0];

    expect(counted(3)).toMatchObject({ input: "tap", target: 3, counted: 3 });
    expect(counted("3")).toMatchObject({ counted: "3" });
    expect(counted(" 3 ")).toMatchObject({ counted: "3" });
  });

  it("writes a build as nothing where its answer is not a count", () => {
    // 17b's own bar: three quarters, stored as "3/4". Three pieces are not
    // that answer, and nothing here composes "3/4" out of them.
    for (const answer of ["3/4", "0.75", 2, "2", true]) {
      const built = calcOf(
        quarters({ steps: [step({ input: "tap", answer, tapCount: 3 })] }),
      )?.steps[0];
      expect(built, String(answer)).toMatchObject({ input: "tap", target: 3 });
      expect(built, String(answer)).not.toHaveProperty("counted");
    }
  });

  it("refuses a count the bar cannot hold, rather than clamping it", () => {
    for (const tapCount of [5, 0, -1, 3.5, null, "3"]) {
      expect(
        calcOf(quarters({ steps: [step({ input: "tap", tapCount })] })),
        String(tapCount),
      ).toBeUndefined();
    }
  });

  it("refuses a tap step with nothing to build on", () => {
    expect(calcOf(quarters({ manipulative: null }))).toBeUndefined();
  });

  it("builds into D149's array: rows of parts columns, up to every place", () => {
    const array = (tapCount: number) =>
      calcOf(
        quarters({
          manipulative: { kind: "array", parts: 4, rows: 3, labels: [] },
          steps: [step({ input: "tap", tapCount })],
        }),
      );

    expect(array(12)?.manipulative).toEqual({
      kind: "array",
      parts: 4,
      rows: 3,
      pieceLabels: [],
    });
    expect(array(12)?.steps[0]).toMatchObject({ input: "tap", target: 12 });
    // More than the places drawn is refused, never clamped.
    expect(array(13)).toBeUndefined();
  });

  it("builds along D149's number line, up to its last position", () => {
    const line = (tapCount: number) =>
      calcOf(
        quarters({
          manipulative: { kind: "number_line", parts: 5, labels: ["a"] },
          steps: [step({ input: "tap", tapCount })],
        }),
      );

    expect(line(4)?.manipulative).toEqual({
      kind: "number_line",
      parts: 5,
      // No number-line scaffold says otherwise: its first position (B111).
      start: 0,
      pieceLabels: ["a"],
    });
    // Five positions have room for four hops.
    expect(line(5)).toBeUndefined();
  });

  it("starts a number-line build at its scaffold's start (B111)", () => {
    const from = (start: unknown, tapCount = 2) =>
      calcOf(
        quarters({
          scaffold: { kind: "number_line", parts: 6, start },
          manipulative: { kind: "number_line", parts: 6 },
          steps: [step({ input: "tap", tapCount })],
        }),
      );

    expect(from(2)?.manipulative).toMatchObject({ kind: "number_line", start: 2 });
    expect(from("3")?.manipulative).toMatchObject({ start: 3 });
    // "Older payloads default to 0."
    expect(from(null)?.manipulative).toMatchObject({ start: 0 });
    expect(from(undefined)?.manipulative).toMatchObject({ start: 0 });
    // From 2 on a line of six positions there is room for three hops.
    expect(from(2, 3)?.steps[0]).toMatchObject({ target: 3 });
    expect(from(2, 4)).toBeUndefined();
    // A start that names no position, or leaves no hop, is not moved.
    for (const start of [2.5, -1, "two", true, 5, 9]) {
      expect(from(start), String(start)).toBeUndefined();
    }
  });

  it("builds counters into D149's dots: rows of parts round places (B112)", () => {
    const counters = (tapCount: number) =>
      calcOf(
        quarters({
          manipulative: { kind: "counters", parts: 5, rows: 2, labels: [] },
          steps: [step({ input: "tap", tapCount })],
        }),
      );

    expect(counters(6)?.manipulative).toEqual({
      kind: "counters",
      parts: 5,
      rows: 2,
      pieceLabels: [],
    });
    expect(counters(10)?.steps[0]).toMatchObject({ input: "tap", target: 10 });
    expect(counters(11)).toBeUndefined();
  });

  it("reads the scaffold's bar and dots as the builds they name (B112)", () => {
    const kindOf = (manipulative: unknown) =>
      calcOf(
        quarters({ manipulative, steps: [step({ input: "tap", tapCount: 2 })] }),
      )?.manipulative?.kind;

    expect(kindOf({ kind: "bar", parts: 4 })).toBe("fraction_bar");
    expect(kindOf({ kind: "dots", parts: 5, rows: 2 })).toBe("counters");
  });

  it("pairs a build's piece ids with its pieces, or reads none (B109)", () => {
    const ids = (pieceIds: string[]) =>
      calcOf(
        quarters({
          manipulative: { kind: "fraction_bar", parts: 4, pieceIds },
        }),
      )?.manipulative;

    expect(ids(["p1", "p2", "p3", "p4"])).toMatchObject({
      pieceIds: ["p1", "p2", "p3", "p4"],
    });
    // Three ids for four pieces: which piece each names is not said.
    expect(ids(["p1", "p2", "p3"])).not.toHaveProperty("pieceIds");
  });

  it("builds place value into the place-value scaffold's columns, and nowhere else", () => {
    // "marks are the piece counts for the columns named by labels".
    const placeValue = (scaffold: unknown) =>
      calcOf(
        quarters({
          scaffold,
          manipulative: { kind: "place_value", parts: 1 },
          steps: [step({ input: "tap", tapCount: 3 })],
        }),
      );

    expect(
      placeValue({ kind: "place_value", parts: 1, marks: [1, 2, 0], labels: ["H", "T", "O"] })
        ?.manipulative,
    ).toEqual({
      kind: "place_value",
      columns: [
        { count: 1, label: "H" },
        { count: 2, label: "T" },
        { count: 0, label: "O" },
      ],
    });
    // No place-value scaffold, no count per column: nothing to build into.
    expect(placeValue(null)).toBeUndefined();
    expect(placeValue({ kind: "bar", parts: 4, marks: [1] })).toBeUndefined();
    // Every column empty: a build finished by doing nothing.
    expect(placeValue({ kind: "place_value", parts: 1, marks: [0, 0, 0] })).toBeUndefined();
  });

  it("builds no kind outside the wire's five", () => {
    expect(
      calcOf(quarters({ manipulative: { kind: "pie", parts: 4, rows: 1 } })),
    ).toBeUndefined();
  });

  it("builds a fraction bar on one row only, as 17b draws it", () => {
    expect(
      calcOf(quarters({ manipulative: { kind: "fraction_bar", parts: 4, rows: 2 } })),
    ).toBeUndefined();
  });

  it("refuses a bar with no parts to divide", () => {
    expect(
      calcOf(quarters({ manipulative: { kind: "fraction_bar", parts: 0 } })),
    ).toBeUndefined();
  });
});

describe("the scaffold drawing", () => {
  const drawn = (scaffold: unknown) => calcOf(algebra({ scaffold }))?.scaffold;

  it("draws a bar for each rendered row, a mark to each where they pair", () => {
    expect(
      drawn({
        kind: "bar",
        parts: 5,
        rows: 2,
        marks: [3, 1],
        labels: ["3/5", "1/5"],
      }),
    ).toEqual({
      kind: "bar",
      parts: 5,
      rows: 2,
      quantities: [
        { count: 3, label: "3/5" },
        { count: 1, label: "1/5" },
      ],
      partLabels: [],
    });
  });

  it("lays several marks on one bar: marks do not create rows (9 Oct)", () => {
    // SCRUM-177's own example. "A bar may therefore have more marks than rows."
    const one = {
      kind: "bar",
      parts: 5,
      rows: 1,
      quantities: [
        { count: 3, label: "3/5" },
        { count: 1, label: "1/5" },
      ],
      partLabels: [],
    };
    expect(
      drawn({ kind: "bar", parts: 5, rows: 1, marks: [3, 1], labels: ["3/5", "1/5"] }),
    ).toEqual(one);
    // Left out, `rows` is 1, as the spec defaults it.
    expect(drawn({ kind: "bar", parts: 5, marks: [3, 1], labels: ["3/5", "1/5"] })).toEqual(
      one,
    );
    // More than the one bar holds, end to end, is refused, never clamped.
    expect(drawn({ kind: "bar", parts: 5, rows: 1, marks: [3, 3] })).toBeUndefined();
    // Several marks over several bars, but not one each: which bar is not said.
    expect(drawn({ kind: "bar", parts: 5, rows: 3, marks: [3, 1] })).toBeUndefined();
  });

  it("pairs a label with its mark, or with its part where there are no marks", () => {
    // Fewer labels than marks: the rest are unnamed.
    expect(
      drawn({ kind: "bar", parts: 4, rows: 2, marks: [1, 2], labels: ["1/4"] }),
    ).toMatchObject({ quantities: [{ count: 1, label: "1/4" }, { count: 2 }] });
    expect(drawn({ kind: "bar", parts: 4, rows: 2, labels: ["a", "b"] })).toEqual({
      kind: "bar",
      parts: 4,
      rows: 2,
      quantities: [],
      partLabels: ["a", "b"],
    });
    // A label with no mark of its own, or more part labels than parts.
    expect(drawn({ kind: "bar", parts: 4, marks: [3], labels: ["1", "2"] })).toBeUndefined();
    expect(drawn({ kind: "bar", parts: 2, labels: ["a", "b", "c"] })).toBeUndefined();
  });

  it("draws nothing for a kind outside D149's five, and keeps the steps", () => {
    // D149 (8 Oct): `bar`, `number_line`, `dots`, `array`, `place_value`, and
    // no others reach the player - backend normalises the legacy names. A kind
    // that still arrives is drawn as nothing rather than as a guess, and the
    // calculation itself goes on: its steps and equation are the payload's.
    for (const kind of ["pie", "fraction_bars", "fraction_bar", "counters"]) {
      const calc = calcOf(algebra({ scaffold: { kind, parts: 4, marks: [1] } }));
      expect(calc?.scaffold, kind).toBeUndefined();
      expect(calc?.steps.length, kind).toBeGreaterThan(0);
    }
  });

  it("names each mark and label by its id where the payload gives them (B109)", () => {
    expect(
      drawn({
        kind: "bar",
        parts: 4,
        rows: 2,
        marks: [1, 2],
        labels: ["1/4"],
        markIds: ["m1", "m2"],
        labelIds: ["l1"],
      }),
    ).toMatchObject({
      quantities: [
        { count: 1, label: "1/4", id: "m1", labelId: "l1" },
        { count: 2, id: "m2" },
      ],
    });
    // Labels with no marks are a part's, and so are their ids.
    expect(
      drawn({ kind: "number_line", parts: 3, labels: ["0", "", "2"], labelIds: ["a", "b", "c"] }),
    ).toMatchObject({ partLabels: ["0", "", "2"], partLabelIds: ["a", "b", "c"] });
    // Ids that do not pair one to one name nothing.
    const unpaired = drawn({ kind: "bar", parts: 4, rows: 2, marks: [1, 2], markIds: ["m1"] });
    expect(unpaired).toMatchObject({ quantities: [{ count: 1 }, { count: 2 }] });
    expect(JSON.stringify(unpaired)).not.toContain("m1");
  });

  it("draws nothing when the payload carries no scaffold", () => {
    // Absence is the instruction. Nothing is inferred from the notation.
    expect(drawn(null)).toBeUndefined();
    expect(drawn(undefined)).toBeUndefined();
  });

  it("draws D149's dots as the array is drawn: rows of parts places, filled in order", () => {
    expect(drawn({ kind: "dots", parts: 5, rows: 2, marks: [6] })).toEqual({
      kind: "dots",
      parts: 5,
      rows: 2,
      quantities: [{ count: 6 }],
      partLabels: [],
    });
    expect(drawn({ kind: "dots", parts: 5, rows: 2, marks: [6, 5] })).toBeUndefined();
  });

  it("draws D149's number line as parts positions, a mark at a position", () => {
    // "Cells or positions in one row": a line of 4 has positions 0 to 3.
    expect(
      drawn({ kind: "number_line", parts: 4, marks: ["3"], labels: ["3"] }),
    ).toEqual({
      kind: "number_line",
      parts: 4,
      points: [{ count: 3, label: "3" }],
      partLabels: [],
    });
    expect(drawn({ kind: "number_line", parts: 4, marks: [4] })).toBeUndefined();
    // No marks: a part's label is its position's.
    expect(
      drawn({ kind: "number_line", parts: 3, labels: ["0", "", "2"] }),
    ).toEqual({ kind: "number_line", parts: 3, points: [], partLabels: ["0", "", "2"] });
    expect(drawn({ kind: "number_line", parts: 4, rows: 2, marks: [3] })).toBeUndefined();
  });

  it("fills D149's array of parts columns in reading order (9 Oct)", () => {
    // "For array, parts is the number of columns in one row. Total cells are
    // parts × rows."
    const array = (marks: number[]) => drawn({ kind: "array", parts: 4, rows: 3, marks });
    expect(array([4, 4, 0])).toEqual({
      kind: "array",
      parts: 4,
      rows: 3,
      quantities: [{ count: 4 }, { count: 4 }, { count: 0 }],
      partLabels: [],
    });
    // Marks do not create rows: one mark may fill more than one.
    expect(array([12])).toMatchObject({ quantities: [{ count: 12 }] });
    expect(array([5, 2])).toMatchObject({ quantities: [{ count: 5 }, { count: 2 }] });
    expect(array([13])).toBeUndefined();
    // A run's label, wrapping a row, has nowhere a frame puts it.
    expect(
      drawn({ kind: "array", parts: 4, rows: 3, marks: [4], labels: ["four"] }),
    ).toBeUndefined();
  });

  it("draws D149's place value as three columns, named only by the payload", () => {
    expect(
      drawn({
        kind: "place_value",
        parts: 1,
        marks: [1, 2, 3],
        labels: ["Hundreds", "Tens", "Ones"],
      }),
    ).toEqual({
      kind: "place_value",
      places: [
        { count: 1, label: "Hundreds" },
        { count: 2, label: "Tens" },
        { count: 3, label: "Ones" },
      ],
    });
    // No labels, no names: the frame's would be wrong for tenths.
    expect(drawn({ kind: "place_value", parts: 1, marks: [0, 4, 7] })).toEqual({
      kind: "place_value",
      places: [{ count: 0 }, { count: 4 }, { count: 7 }],
    });
  });

  it("draws place value only as D149's three columns on one row", () => {
    for (const marks of [[2, 3], [1, 2, 3, 4]]) {
      expect(drawn({ kind: "place_value", parts: 1, marks }), String(marks)).toBeUndefined();
    }
    expect(
      drawn({ kind: "place_value", parts: 1, rows: 2, marks: [1, 2, 3] }),
    ).toBeUndefined();
  });

  it("draws nothing it would have to reinterpret", () => {
    const cases = {
      "a fractional mark": { kind: "bar", parts: 4, marks: [2.5] },
      "more than the bar holds": { kind: "bar", parts: 4, marks: [7] },
      "a mark that is not a count": { kind: "bar", parts: 4, marks: ["3/4"] },
      "labels with no marks of their own": {
        kind: "number_line",
        parts: 5,
        marks: [3],
        labels: ["0", "1", "2", "3", "4"],
      },
    };
    for (const [why, scaffold] of Object.entries(cases)) {
      expect(drawn(scaffold), why).toBeUndefined();
    }
  });

  it("keeps the calculation when only its drawing is refused", () => {
    // The steps are the mechanism; the drawing is beside them.
    const calc = calcOf(
      algebra({ scaffold: { kind: "bar", parts: 4, marks: [9] } }),
    );

    expect(calc?.steps).toHaveLength(3);
    expect(calc?.scaffold).toBeUndefined();
  });
});

/*
 * Lydia, 17 Oct (#5): "Calculations stop opening as plain text. The app
 * offers text or interactive, the backend sends interactive or visual. Agree
 * it is interactive and visual only, and match." Teslim, 19 Oct: "A valid one
 * advertises interactive only, with the scaffold inside the player.
 * Invalid/missing calculation data falls back to source text and available
 * audio ... If frontend validation rejects it, render the returned source
 * body rather than a blank section."
 */
describe("what a calculation segment offers", () => {
  const PICTURE = {
    type: "ai_generated_image",
    imageUrl: "https://cdn.example/sum.png",
    caption: "Two quarters and one quarter",
    qualityValidated: true,
  };
  const CLIP = {
    audioUrl: "https://cdn.example/sum.mp3",
    script: "We move the letters to one side.",
  };
  const offered = (over: Partial<ContentSegment>) => {
    const built = lessonFromContent(lesson(segment(over)));
    if (!built) throw new Error("the adapter refused the whole lesson");
    return built.segments[0];
  };
  /** One step nobody can be right about: the whole variant is refused. */
  const UNMARKABLE = algebra({
    steps: [step(), step({ stepId: "st-2", answer: null })],
  });

  it("offers a calculation it can draw as the solver alone", () => {
    // Whatever the server's list says beside it, and whatever else it sent:
    // never its text, never a picture, never its narration in place of it.
    for (const availableModalities of [
      ["interactive"],
      ["text", "interactive"],
      ["interactive", "visual"],
      ["text", "visual", "audio", "interactive"],
    ]) {
      const built = offered({
        mechanism: "co_construction",
        availableModalities,
        calculationVariant: algebra(),
        visualVariant: PICTURE,
        audioVariant: CLIP,
      } as unknown as Partial<ContentSegment>);

      expect(built.modalities, availableModalities.join()).toEqual([
        "interactive",
      ]);
      expect(built.calculation).toBeDefined();
      expect(built).not.toHaveProperty("calculationRefused");
    }
  });

  it("gives one the engine chose as co-construction that our checks refuse as its source text, and says why", () => {
    const built = offered({
      mechanism: "co_construction",
      availableModalities: ["interactive"],
      calculationVariant: UNMARKABLE,
    } as unknown as Partial<ContentSegment>);

    // Its text, never a blank section.
    expect(built.modalities).toEqual(["text"]);
    expect(built.text?.body.default).toBe("We move the letters to one side.");
    expect(built.calculation).toBeUndefined();
    expect(built.calculationVariant).toBeUndefined();
    // Why, by position and in words about our checks, for the report.
    expect(built.calculationRefused).toBe(
      "step 2 of 2: a number step with no stored answer",
    );
  });

  it("adds its narration where it has a clip, and never its picture", () => {
    for (const availableModalities of [["interactive"], ["interactive", "visual"]]) {
      const built = offered({
        mechanism: "co_construction",
        availableModalities,
        calculationVariant: UNMARKABLE,
        visualVariant: PICTURE,
        audioVariant: CLIP,
      } as unknown as Partial<ContentSegment>);

      // A picture of a sum with no words was the lone channel here before.
      expect(built.modalities, availableModalities.join()).toEqual([
        "text",
        "audio",
      ]);
      expect(built.visual).toBeUndefined();
      expect(built.audio?.src).toBe(CLIP.audioUrl);
    }
  });

  it("says why in our words, never the lesson's", () => {
    const refused = (variant: CalculationVariant) =>
      offered({
        mechanism: "co_construction",
        availableModalities: ["interactive"],
        calculationVariant: variant,
      } as unknown as Partial<ContentSegment>).calculationRefused;

    expect(refused(algebra({ steps: [] }))).toBe("no steps");
    expect(
      refused(
        algebra({
          steps: [
            step({
              input: "choice",
              answer: "5x",
              options: [{ value: "5x", label: "Only one" }],
            }),
          ],
        }),
      ),
    ).toBe("step 1 of 1: a choice with fewer than two options");
    expect(
      refused(algebra({ steps: [step(), step({ input: undefined })] })),
    ).toBe("step 2 of 2: a step with no input this app draws");
    const why = refused(UNMARKABLE) ?? "";
    for (const words of ["Subtract", "letters", "3x - 4", "st-2"]) {
      expect(why).not.toContain(words);
    }
  });

  it("gives a payload it cannot even read as its text, rather than losing the lesson", () => {
    // This threw from the adapter, and the whole lesson went to its error screen.
    const unreadable = [
      algebra({ steps: null }),
      algebra({ completionStatement: null }),
    ];
    const reasons = unreadable.map((variant) => {
      const built = offered({
        mechanism: "co_construction",
        availableModalities: ["interactive"],
        calculationVariant: variant,
      } as unknown as Partial<ContentSegment>);
      expect(built.modalities).toEqual(["text"]);
      return built.calculationRefused;
    });

    expect(reasons).toEqual([
      "no steps",
      "the payload could not be read (TypeError)",
    ]);
  });

  it("gives one the engine chose as co-construction with no payload at all as its text", () => {
    const built = offered({
      mechanism: "co_construction",
      availableModalities: ["interactive"],
      calculationVariant: null,
    } as unknown as Partial<ContentSegment>);

    expect(built.modalities).toEqual(["text"]);
    expect(built.calculationRefused).toBe("no calculation payload");
  });

  it("renders the server's own fallback as the server offers it, with nothing to report", () => {
    // The server could not build it: it sends no variant and offers text,
    // and audio where it made some, for a teacher to review.
    // Its mechanism is then explanation: the engine's rule reads the variant.
    const withClip = offered({
      mechanism: "explanation",
      availableModalities: ["text", "audio"],
      calculationVariant: null,
      audioVariant: CLIP,
    } as unknown as Partial<ContentSegment>);
    const textOnly = offered({
      mechanism: "explanation",
      availableModalities: ["text"],
      calculationVariant: null,
      audioVariant: CLIP,
    } as unknown as Partial<ContentSegment>);

    expect(withClip.modalities).toEqual(["text", "audio"]);
    expect(textOnly.modalities).toEqual(["text"]);
    expect(withClip).not.toHaveProperty("calculationRefused");
    expect(textOnly).not.toHaveProperty("calculationRefused");
  });

  /*
   * S35: THE ENGINE'S `mechanism` SAYS WHICH SECTIONS ARE CO-CONSTRUCTION.
   * A variant being there is not the engine saying so: a drawable one beside
   * any other mechanism, or none, is no calculation and nothing to report.
   */
  it("draws no solver where the engine chose anything but co-construction", () => {
    for (const mechanism of ["explanation", "interactive"]) {
      const built = offered({
        mechanism,
        availableModalities: ["text", "interactive"],
        calculationVariant: algebra(),
      } as unknown as Partial<ContentSegment>);

      expect(built.calculation, mechanism).toBeUndefined();
      expect(built.calculationVariant, mechanism).toBeUndefined();
      expect(built.modalities, mechanism).toEqual(["text"]);
      expect(built.text?.body.default).toBe("We move the letters to one side.");
      // The engine chose; nothing failed.
      expect(built, mechanism).not.toHaveProperty("calculationRefused");
      expect(built.mechanism).toBe(mechanism);
    }
  });

  it("opens a copy with no mechanism as its text, with nothing to report (rule 5)", () => {
    // Only a copy saved before 1 Dec has none. Its calculation is not guessed
    // back from the variant, and an old copy is not a fault.
    const drawable = offered({
      availableModalities: ["interactive"],
      calculationVariant: algebra(),
    } as unknown as Partial<ContentSegment>);
    const noPayload = offered({
      availableModalities: ["interactive"],
      calculationVariant: null,
    } as unknown as Partial<ContentSegment>);

    for (const built of [drawable, noPayload]) {
      expect(built.calculation).toBeUndefined();
      expect(built.modalities).toEqual(["text"]);
      expect(built).not.toHaveProperty("calculationRefused");
      expect(built).not.toHaveProperty("mechanism");
    }
  });

  it("keeps the engine's mechanism on what it builds, refused or drawn", () => {
    const drawn = offered({
      mechanism: "co_construction",
      availableModalities: ["interactive"],
      calculationVariant: algebra(),
    } as unknown as Partial<ContentSegment>);
    const refused = offered({
      mechanism: "co_construction",
      availableModalities: ["interactive"],
      calculationVariant: UNMARKABLE,
    } as unknown as Partial<ContentSegment>);

    expect(drawn.mechanism).toBe("co_construction");
    // The report a fallback sends names what was meant to draw.
    expect(refused.mechanism).toBe("co_construction");
    expect(refused.calculationRefused).toBeDefined();
  });
});
