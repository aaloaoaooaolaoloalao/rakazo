import { describe, expect, it } from "vitest";
import { dedupeShareTargets } from "./share-composer-targets";

describe("dedupeShareTargets", () => {
  it("keeps the first bot or group for each id and drops blanks", () => {
    expect(
      dedupeShareTargets([
        { kind: "bot", id: " b ", name: " Ada " },
        { kind: "bot", id: "b", name: "Again" },
        { kind: "group", id: "b", name: "Team" },
        { kind: "bot", id: " ", name: "Nope" },
        { kind: "group", id: "g", name: "  " },
      ]),
    ).toEqual([
      { kind: "bot", id: "b", name: "Ada" },
      { kind: "group", id: "b", name: "Team" },
    ]);
  });
});
