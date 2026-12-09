import { describe, expect, it } from "vitest";
import { MAX_SPACES_PER_MEMBER, maxCreatedSpacesPerMember } from "./spaces.js";

describe("maxCreatedSpacesPerMember", () => {
  it("keeps each person to their own Space on SparkAI", () => {
    expect(maxCreatedSpacesPerMember({ SPARK: "1" })).toBe(1);
    expect(maxCreatedSpacesPerMember({})).toBe(MAX_SPACES_PER_MEMBER);
  });
});
