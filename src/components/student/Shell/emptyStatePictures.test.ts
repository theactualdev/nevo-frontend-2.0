import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

/**
 * The school's empty-state pictures are design's own exports, byte for byte
 * (the Hub, 8 Dec, a sibling of the Teacher lane's /me fix). 29 Empty States
 * and the Lessons Frame draw a search's and a chip's empty list over
 * `illustration-empty-search.png`, Progress's empty states over
 * `illustration-empty-progress-cut.png`, and "no lessons" over
 * `illustration-empty-lessons-cut.png`. Each hash is the export's in
 * nevo-design-outputs/student/uploads (14ce0da), the same file in Individual
 * Learner/uploads; a different file under the same name fails here.
 */
const EXPORTS: Record<string, string> = {
  "empty-search.png": "2409ea7aced7a3381de6950eba1303462d3e49a47422003fa3f94a8c4d6e6cb5",
  "empty-progress-cut.png": "5b2063f630b1179f34412825bf1219de0768b78968d7c1ca73ce0f381b979032",
  "empty-lessons-cut.png": "e1153758626e2b33ef6754f506507d0e74a7836df725c8bb0f2b890b189d3dae",
};

describe("the school's empty-state pictures are design's exports", () => {
  it.each(Object.entries(EXPORTS))("public/illustrations/%s", (file, sha256) => {
    const bytes = readFileSync(join(process.cwd(), "public", "illustrations", file));
    expect(createHash("sha256").update(bytes).digest("hex")).toBe(sha256);
  });
});
