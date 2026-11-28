import { describe, expect, it } from "vitest";
import { layoutSparkDots, poseAt } from "./spark-dot-geometry";
import type { SparkTrick } from "./spark-tricks";
import { SPARK_FRENZY, SPARK_TRICKS, trickBlinks, trickDots } from "./spark-tricks";

const body = layoutSparkDots("blob", 64, "#FFFFFF", poseAt("idle", 0, true), "dark");

describe("spark tricks", () => {
  it.each<SparkTrick>([...SPARK_TRICKS, SPARK_FRENZY])(
    "%s moves the dots mid-way and leaves them where they were",
    (trick) => {
      expect(trickDots(body, 64, trick, 0)).toEqual(body);
      expect(trickDots(body, 64, trick, 1)).toEqual(body);
      const middle = trickDots(body, 64, trick, 0.45);
      const moved = middle.filter(
        (dot, index) =>
          Math.abs(dot.x - body[index]!.x) + Math.abs(dot.y - body[index]!.y) > 0.5 ||
          Math.abs(dot.d - body[index]!.d) > 0.3,
      );
      expect(moved.length).toBeGreaterThan(body.length / 4);
    },
  );

  it("blinks as a trick starts and again as it ends, not in between", () => {
    expect(trickBlinks(0.05)).toBe(true);
    expect(trickBlinks(0.5)).toBe(false);
    expect(trickBlinks(0.9)).toBe(true);
  });

  it("keeps the eyes squeezed shut through the frenzy's spin", () => {
    expect(trickBlinks(0.6, SPARK_FRENZY)).toBe(true);
    expect(trickBlinks(0.05, SPARK_FRENZY)).toBe(false);
  });
});
