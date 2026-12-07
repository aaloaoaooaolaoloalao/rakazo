import { expect, test } from "vitest";
import { timeUntilParts } from "./time-until";

const now = Date.parse("2026-12-07T00:00:00Z");
const at = (minutes: number) => new Date(now + minutes * 60_000).toISOString();

test("splits the time left into days, hours and minutes", () => {
  expect(timeUntilParts(at(12 * 60 + 45), now)).toEqual({
    days: 0,
    hours: 12,
    minutes: 45,
    totalHours: 12,
  });
  expect(timeUntilParts(at(3 * 1440 + 240), now)).toMatchObject({ days: 3, hours: 4 });
});

test("has nothing to show without a date", () => {
  expect(timeUntilParts(null, now)).toBeNull();
});
