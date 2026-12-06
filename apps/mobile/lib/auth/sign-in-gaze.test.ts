import { describe, expect, it } from "vitest";
import { signInGaze } from "./sign-in-gaze";

describe("signInGaze", () => {
  it("lets the agent glance around when no field is focused", () => {
    expect(signInGaze(null, 0, false, false)).toBeUndefined();
  });

  it("follows the end of the text as it grows", () => {
    expect(signInGaze("email", 2, false, false)?.dx).toBe(-1);
    expect(signInGaze("email", 25, false, false)?.dx).toBe(1);
  });

  it("follows the text the other way right to left", () => {
    expect(signInGaze("name", 2, false, true)?.dx).toBe(1);
  });

  it("covers both eyes for a hidden password and one for a shown one", () => {
    expect(signInGaze("password", 4, false, false)?.cover).toBe("both");
    expect(signInGaze("password", 4, true, false)?.cover).toBe("peek");
  });

  it("returns the same object for the same look", () => {
    expect(signInGaze("email", 1, false, false)).toBe(signInGaze("email", 3, false, false));
  });
});
