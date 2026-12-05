import { describe, expect, it } from "vitest";
import { invalidFields } from "./validation";

/** The body e074d67's validation handler sends with a 422 (`nevo/main.py`). */
const refusal = (...locations: unknown[]) => ({
  detail: {
    code: "validation_error",
    message: "Request validation failed.",
    errors: locations.map((location) => ({
      type: "value_error",
      location,
      message: "value is not a valid email address",
    })),
  },
});

describe("invalidFields", () => {
  it("names the body field the server refused", () => {
    expect(invalidFields(refusal(["body", "email"]))).toEqual(["email"]);
  });

  it("names each field once, in the server's order", () => {
    expect(
      invalidFields(refusal(["body", "name"], ["body", "email"], ["body", "name"])),
    ).toEqual(["name", "email"]);
  });

  it("takes the last name in a nested location", () => {
    expect(invalidFields(refusal(["body", "guardian", "guardianContact"]))).toEqual([
      "guardianContact",
    ]);
  });

  it("skips a location that ends on an index or the body itself", () => {
    expect(invalidFields(refusal(["body", "items", 0], ["body"]))).toEqual([]);
  });

  it("names nothing a query or path refused - nobody typed those", () => {
    expect(invalidFields(refusal(["query", "email"], ["path", "token"]))).toEqual([]);
  });

  it("names nothing for FastAPI's stock shape, which this backend does not send", () => {
    expect(invalidFields({ detail: [{ loc: ["body", "email"], msg: "x" }] })).toEqual([]);
  });

  it("names nothing for any other body", () => {
    for (const body of [undefined, null, "Unprocessable", {}, { detail: "x" }, { detail: { code: "x" } }]) {
      expect(invalidFields(body)).toEqual([]);
    }
  });
});
