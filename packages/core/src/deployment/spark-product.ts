/** Whether this API/worker process is a SparkAI product deployment (docker `SPARK=1`). */
export function sparkProductEnabled(env: NodeJS.ProcessEnv = process.env): boolean {
  return (
    sparkPublicFlag(env.SPARK) ||
    sparkPublicFlag(env.EXPO_PUBLIC_SPARK) ||
    sparkPublicFlag(env.VITE_SPARK) ||
    importMetaSparkFlag()
  );
}

function importMetaSparkFlag(): boolean {
  if (typeof import.meta === "undefined") return false;
  const vite = (import.meta as ImportMeta & { env?: Record<string, string | undefined> }).env
    ?.VITE_SPARK;
  return sparkPublicFlag(vite);
}

function sparkPublicFlag(value: string | undefined): boolean {
  const normalized = value?.trim().toLowerCase();
  return normalized === "1" || normalized === "true" || normalized === "yes";
}
