import { describe, expect, it } from "vitest";
import { render, screen } from "@testing-library/react";
import { DeliveryWarnings } from "./DeliveryWarnings";

/**
 * L114 (Lydia, 1 Dec): OB-05's lines for what didn't send, naming who - only
 * when the server says so. Dark until S53 feeds it names.
 */
describe("what didn't send at activation (L114)", () => {
  it("says nothing when everything went", () => {
    const { container } = render(<DeliveryWarnings teacherNames={[]} parentNames={[]} />);
    expect(container.textContent).toBe("");
  });

  it("names the teachers, and sends the admin to Invitations to try again", () => {
    const { container } = render(
      <DeliveryWarnings teacherNames={["Ada Obi", "Bola Bello", "Chidi Okeke"]} parentNames={[]} />,
    );
    expect(container.textContent).toBe(
      "Some invitations didn’t send: Ada Obi, Bola Bello and Chidi Okeke. You can send them again from Invitations.",
    );
    expect(screen.getByRole("link", { name: "Invitations" })).toHaveAttribute("href", "/admin/invitations");
  });

  it("names the parents with no link - there is nowhere to resend them from yet", () => {
    const { container } = render(
      <DeliveryWarnings teacherNames={[]} parentNames={["Ngozi Okafor", "Musa Bello"]} />,
    );
    expect(container.textContent).toBe("Some consent requests didn’t send: Ngozi Okafor and Musa Bello.");
    expect(screen.queryByRole("link")).toBeNull();
  });

  it("says both when both happened, and leaves out blank names", () => {
    const { container } = render(
      <DeliveryWarnings teacherNames={["Ada Obi", "  "]} parentNames={["Ngozi Okafor"]} />,
    );
    expect(container.textContent).toBe(
      "Some invitations didn’t send: Ada Obi. You can send them again from Invitations.Some consent requests didn’t send: Ngozi Okafor.",
    );
  });
});
