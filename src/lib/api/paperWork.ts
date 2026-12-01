import { api } from "./client";

/**
 * PAPER WORK, TYPED: the route for a child with no camera (Lydia, 25 Nov,
 * L59: "the server accepts typed steps and says whether they matched").
 *
 * `POST /api/v1/students/me/lessons/{lesson_id}/paper-work/typed`
 * (`TypedPaperWorkWrite` -> `TypedPaperWorkResponse`, live). The steps are a
 * check's own guided steps, every one and in their order, each with what the
 * child typed (the server answers 422 `paper_work_steps_out_of_order`
 * otherwise, and 409 where the check's steps are not approved or cannot be
 * marked). `clientSubmissionId` makes a send that is sent again the same
 * submission, not a second one.
 *
 * WHETHER IT PASSES THE CHECK IS THE SERVER'S WORD, `countsAsCheckPass`
 * (Lydia, 1 Dec, L103: "A matched typed submission counts as the check's
 * pass, decided on the server"). Live it is always false - evidence of the
 * working, marked step by step - until S38 lands; nothing here passes a
 * check on `status` alone.
 */
export interface TypedPaperStep {
  stepId: string;
  answer: string;
}

export interface TypedPaperWorkWrite {
  sessionId: string;
  segmentId: string;
  questionId: string;
  clientSubmissionId?: string | null;
  steps: TypedPaperStep[];
}

export interface TypedPaperWorkResponse {
  evidenceId: string;
  status: "matched" | "needs_work";
  marks: { stepId: string; matched: boolean }[];
  recordedAt: string;
  /** S38: true where the server counts this submission as the check's pass. */
  countsAsCheckPass?: boolean;
  source?: "typed_no_camera";
}

export const paperWorkApi = {
  submitTyped: (lessonId: string, body: TypedPaperWorkWrite) =>
    api.post<TypedPaperWorkResponse>(
      `/api/v1/students/me/lessons/${encodeURIComponent(lessonId)}/paper-work/typed`,
      body,
    ),
};
