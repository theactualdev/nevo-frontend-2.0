import { describe, expect, it } from "vitest";
import { render, screen } from "@testing-library/react";
import { DeliveryWarnings } from "./DeliveryWarnings";

/**
 * L114 (Lydia, 1 Dec): OB-05's lines for what didn't send, naming who - only
 * when the server says so (S53). A consent request's failure names the child,
 * linked to their record, where the request is sent again (S61).
 */
describe("what didn't send at activation (L114)", () => {
  it("says nothing when everything went", () => {
    const { container } = render(<DeliveryWarnings teacherNames={[]} consentRequests={[]} />);
    expect(container.textContent).toBe("");
  });

  it("names the teachers, and sends the admin to Invitations to try again", () => {
    const { container } = render(
      <DeliveryWarnings teacherNames={["Ada Obi", "Bola Bello", "Chidi Okeke"]} consentRequests={[]} />,
    );
    expect(container.textContent).toBe(
      "Some invitations didn’t send: Ada Obi, Bola Bello and Chidi Okeke. You can send them again from Invitations.",
    );
    expect(screen.getByRole("link", { name: "Invitations" })).toHaveAttribute("href", "/admin/invitations");
  });

  it("names each child, linked to their record, where the request is sent again", () => {
    const { container } = render(
      <DeliveryWarnings
        teacherNames={[]}
        consentRequests={[
          { studentId: "s-1", name: "Amara Okafor" },
          { studentId: "s-2", name: "Musa Bello" },
          { studentId: "s-3", name: "Chidi Eze" },
        ]}
      />,
    );
    expect(container.textContent).toBe(
      "Some consent requests didn’t send: Amara Okafor, Musa Bello and Chidi Eze.",
    );
    expect(screen.getByRole("link", { name: "Amara Okafor" })).toHaveAttribute("href", "/admin/students/s-1");
    expect(screen.getByRole("link", { name: "Musa Bello" })).toHaveAttribute("href", "/admin/students/s-2");
    expect(screen.getByRole("link", { name: "Chidi Eze" })).toHaveAttribute("href", "/admin/students/s-3");
  });

  it("says both when both happened, and leaves out blank names", () => {
    const { container } = render(
      <DeliveryWarnings
        teacherNames={["Ada Obi", "  "]}
        consentRequests={[{ studentId: "s-1", name: "Amara Okafor" }, { studentId: "s-2", name: " " }]}
      />,
    );
    expect(container.textContent).toBe(
      "Some invitations didn’t send: Ada Obi. You can send them again from Invitations.Some consent requests didn’t send: Amara Okafor.",
    );
  });
});
