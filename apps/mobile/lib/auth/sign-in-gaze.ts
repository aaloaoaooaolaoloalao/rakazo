import type { SparkGaze } from "../bots/spark-dot-geometry";

export type SignInField = "name" | "email" | "password";

const looks = new Map<string, SparkGaze>();

/**
 * Where the sign-in agent looks: down at the field being typed in, its eyes following the end of
 * the text, and paws over its eyes for a hidden password (one eye peeks when it is shown).
 * Nothing focused leaves the agent to glance around by itself.
 */
export function signInGaze(
  field: SignInField | null,
  typed: number,
  passwordVisible: boolean,
  rtl: boolean,
): SparkGaze | undefined {
  if (!field) return undefined;
  const along = typed < 8 ? -1 : typed < 20 ? 0 : 1;
  const look: SparkGaze =
    field === "password"
      ? { dx: 0, dy: 0, blinking: false, cover: passwordVisible ? "peek" : "both" }
      : { dx: rtl ? -along : along, dy: 1, blinking: false };
  // The same look is the same object, so the avatar only moves when the look changes.
  const key = `${look.dx}:${look.dy}:${look.cover ?? ""}`;
  const known = looks.get(key);
  if (known) return known;
  looks.set(key, look);
  return look;
}
