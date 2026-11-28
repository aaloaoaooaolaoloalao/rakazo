import type { SparkDot } from "./spark-dot-geometry";

/** The moves the profile mark plays on a tap, in turn. Each one starts and ends at rest. */
export const SPARK_TRICKS = ["jump", "swirl", "burst", "wave"] as const;
/**
 * What quick taps build up to instead of another trick: the character shakes harder and harder,
 * spins twice spread wide, then comes home with a dizzy wobble.
 */
export const SPARK_FRENZY = "frenzy";
export type SparkTrick = (typeof SPARK_TRICKS)[number] | typeof SPARK_FRENZY;

/** How long each trick runs, in ms. */
export const SPARK_TRICK_MS: Record<SparkTrick, number> = {
  jump: 950,
  swirl: 1100,
  burst: 1050,
  wave: 950,
  frenzy: 1900,
};

/**
 * Where every dot is `p` (0 to 1) of the way through a trick. At 0 and at 1 each dot is exactly
 * where `dots` put it, so a trick never leaves the body moved.
 */
export function trickDots(
  dots: readonly SparkDot[],
  size: number,
  trick: SparkTrick,
  p: number,
): SparkDot[] {
  if (p <= 0 || p >= 1) return [...dots];
  const half = size / 2;
  const unit = size / 64;
  return dots.map((dot) => {
    const dx = dot.x - half;
    const dy = dot.y - half;
    const r = Math.min(1, Math.hypot(dx, dy) / half);
    const angle = Math.atan2(dy, dx);
    switch (trick) {
      case "jump": {
        // Higher dots follow a beat late, so the body lands like jelly.
        const lag = (1 - dot.y / size) * 0.08;
        const q = clamp((p - lag) / (1 - 0.08));
        const lift = keys(q, JUMP_LIFT) * unit;
        const squash = keys(q, JUMP_SQUASH);
        return {
          ...dot,
          // Squashed from the feet, and as much wider as it is shorter.
          x: half + dx * (1 + (1 - squash) * 0.6),
          y: size + (dot.y - size) * squash + lift,
        };
      }
      case "swirl": {
        // Outer dots start later, so the turn winds up like a galaxy, then unwinds.
        const q = clamp((p - r * 0.22) / 0.78);
        const turn = easeInOut(q) * Math.PI * 2;
        const pull = 1 - 0.16 * Math.sin(Math.PI * q);
        const reach = Math.hypot(dx, dy) * pull;
        return {
          ...dot,
          x: half + Math.cos(angle + turn) * reach,
          y: half + Math.sin(angle + turn) * reach,
        };
      }
      case "burst": {
        const q = clamp((p - jitter(dot.key) * 0.1) / 0.9);
        // Out fast, then pulled home with a little overshoot.
        const out = q < 0.3 ? easeOut(q / 0.3) : 1 - spring((q - 0.3) / 0.7, 0.3);
        const reach = Math.hypot(dx, dy) + out * size * 0.26 * (0.5 + r * 0.7);
        const twist = angle + out * 0.45;
        return {
          ...dot,
          x: half + Math.cos(twist) * reach,
          y: half + Math.sin(twist) * reach,
          d: dot.d * (1 - 0.35 * Math.max(0, out)),
        };
      }
      case "frenzy": {
        const h = jitter(dot.key);
        // Shakes harder until it lets go, then only a tremble while it spins.
        const shake = keys(p, FRENZY_SHAKE) * unit * 2.4;
        const turn = easeInOut(clamp((p - 0.36) / 0.42)) * Math.PI * 4;
        const spread = 1 + 0.3 * Math.sin(Math.PI * clamp((p - 0.3) / 0.55));
        // Dizzy: a wobble that dies away to nothing by the end.
        const wobble = p > 0.8 ? 0.32 * Math.sin((p - 0.8) * 34) * ((1 - p) / 0.2) : 0;
        const reach = Math.hypot(dx, dy) * spread;
        return {
          ...dot,
          x: half + Math.cos(angle + turn + wobble) * reach + Math.sin(p * 95 + h * 20) * shake,
          y: half + Math.sin(angle + turn + wobble) * reach + Math.cos(p * 81 + h * 13) * shake,
          d: dot.d * (1 + 0.18 * Math.sin(Math.PI * p)),
        };
      }
      default: {
        // "wave": one ring travels from the middle to the rim, swelling and lifting the dots it passes.
        const front = -0.15 + 1.45 * p;
        const swell = Math.exp(-((r - front) ** 2) / 0.02);
        return {
          ...dot,
          y: dot.y - swell * size * 0.06,
          d: dot.d * (1 + 0.75 * swell),
        };
      }
    }
  });
}

/**
 * Whether the eyes are shut `p` of the way through a trick: once as it starts and once at the
 * end, or squeezed shut through the frenzy's spin.
 */
export function trickBlinks(p: number, trick?: SparkTrick): boolean {
  if (trick === SPARK_FRENZY) return p > 0.34 && p < 0.86;
  return (p > 0.02 && p < 0.12) || (p > 0.86 && p < 0.94);
}

type Keys = readonly (readonly [number, number])[];
const JUMP_LIFT: Keys = [
  [0, 0],
  [0.14, 3],
  [0.42, -20],
  [0.7, 0],
  [0.8, 2.5],
  [0.9, 0],
  [1, 0],
];
const FRENZY_SHAKE: Keys = [
  [0, 0],
  [0.08, 0.6],
  [0.34, 1.6],
  [0.42, 0.3],
  [0.78, 0.15],
  [1, 0],
];
const JUMP_SQUASH: Keys = [
  [0, 1],
  [0.14, 0.84],
  [0.3, 1.1],
  [0.62, 1],
  [0.72, 0.88],
  [0.86, 1.04],
  [1, 1],
];

/** A value through keyframes, eased between each pair. */
function keys(p: number, frames: Keys): number {
  for (let i = 1; i < frames.length; i += 1) {
    const [t1, v1] = frames[i]!;
    const [t0, v0] = frames[i - 1]!;
    if (p <= t1) return v0 + (v1 - v0) * easeInOut((p - t0) / (t1 - t0));
  }
  return frames[frames.length - 1]![1];
}

function clamp(p: number): number {
  return Math.min(1, Math.max(0, p));
}

function easeOut(p: number): number {
  return 1 - (1 - clamp(p)) ** 3;
}

function easeInOut(p: number): number {
  const q = clamp(p);
  return q < 0.5 ? 4 * q * q * q : 1 - (-2 * q + 2) ** 3 / 2;
}

/** Settles at 1 with an overshoot, like SwiftUI's `.spring(bounce:)`. */
function spring(p: number, bounce: number): number {
  if (p <= 0) return 0;
  if (p >= 1) return 1;
  return 1 - Math.exp(-6 * p) * Math.cos(p * Math.PI * (1 + bounce * 2.2));
}

/** A stable 0 to 1 per dot, so the burst is uneven but the same every time. */
function jitter(key: string): number {
  let h = 0;
  for (let i = 0; i < key.length; i += 1) h = (Math.imul(h, 31) + key.charCodeAt(i)) >>> 0;
  return (h % 1000) / 1000;
}
