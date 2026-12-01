export type ShareComposerTarget = {
  kind: "bot" | "group";
  id: string;
  name: string;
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
    next.push({ kind: target.kind, id, name });
  }
  return next;
}
