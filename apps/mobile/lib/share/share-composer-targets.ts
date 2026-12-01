import { mobileBotAvatarPresentation } from "../bots/bot-avatar";
import { sparkShape } from "../bots/spark-dot-geometry";

export type ShareComposerTarget = {
  kind: "bot" | "group";
  id: string;
  name: string;
  /** How the sheet draws the agent: a halftone shape and its color. Groups have neither. */
  shape?: string;
  color?: string;
};

/** One row per bot or group. A group may share an id with a bot. */
export function dedupeShareTargets(targets: ShareComposerTarget[]): ShareComposerTarget[] {
  const seen = new Set<string>();
  const next: ShareComposerTarget[] = [];
  for (const target of targets) {
    if (target.kind !== "bot" && target.kind !== "group") continue;
    const id = target.id.trim();
    const name = target.name.trim();
    if (!id || !name) continue;
    const key = `${target.kind}:${id}`;
    if (seen.has(key)) continue;
    seen.add(key);
    next.push({ kind: target.kind, id, name, shape: target.shape, color: target.color });
  }
  return next;
}

/** The halftone shape and color the app draws a bot with. A photo avatar has no color to share. */
export function shareAvatar(bot: { id: string; color: string }): { shape: string; color?: string } {
  const parsed = mobileBotAvatarPresentation(bot.color);
  const color = parsed.kind === "color" || parsed.kind === "shape" ? parsed.color : undefined;
  const shape = sparkShape(parsed.kind === "shape" ? parsed.shapeIndex : undefined, bot.id);
  return { shape, color };
}
