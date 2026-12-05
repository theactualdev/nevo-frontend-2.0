import { describe, expect, it } from "vitest";
import { render, screen } from "@testing-library/react";
import { LearnerRouteProvider, useLearnerRoute } from "./learnerRoute";

function Says() {
  return <p>{useLearnerRoute()}</p>;
}

describe("useLearnerRoute", () => {
  it("is the school's when no /me page says otherwise", () => {
    render(<Says />);
    expect(screen.getByText("school")).toBeInTheDocument();
  });

  it("is /me's inside a /me page's provider", () => {
    render(
      <LearnerRouteProvider route="me">
        <Says />
      </LearnerRouteProvider>,
    );
    expect(screen.getByText("me")).toBeInTheDocument();
  });

  it("is the nearest provider's, so a school screen nested in /me is not", () => {
    render(
      <LearnerRouteProvider route="me">
        <LearnerRouteProvider route="school">
          <Says />
        </LearnerRouteProvider>
      </LearnerRouteProvider>,
    );
    expect(screen.getByText("school")).toBeInTheDocument();
  });
});
