import { describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import MeCalibrationPage, { metadata } from "./page";

/**
 * /me/lessons/{lessonId}/calibration: 58 for the lesson in the address. The
 * screen is tested on its own (`MeCalibration`); here, that the page hands it
 * the lesson, and names the tab for the frame.
 */
vi.mock("@/components/me/calibration/MeCalibration", () => ({
  MeCalibration: ({ lessonId }: { lessonId: string }) => <p>{`58 for ${lessonId}`}</p>,
}));

describe("/me's calibration page", () => {
  it("is 58 for the lesson in the address", async () => {
    render(await MeCalibrationPage({ params: Promise.resolve({ lessonId: "lesson-1" }) }));

    expect(screen.getByText("58 for lesson-1")).toBeInTheDocument();
  });

  it("names the tab for the frame", () => {
    expect(metadata.title).toBe("Calibration - Nevo");
  });
});
