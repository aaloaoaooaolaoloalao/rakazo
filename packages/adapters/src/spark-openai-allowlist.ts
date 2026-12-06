import { canonicalPiProviderId } from "@rakazo/contracts";

import type { DeploymentModelDefaults } from "./models/model-roles.js";

export const SPARK_OPENAI_DEFAULT_MODEL_ID = "gpt-6-luna";
const SPARK_OPENAI_PROVIDER = "openai";

export function parseSparkOpenAiUserIds(env: NodeJS.ProcessEnv = process.env): Set<string> {
  const raw = env.SPARK_OPENAI_USER_IDS?.trim();
  if (!raw) return new Set();
  return new Set(
    raw
      .split(",")
      .map((id) => id.trim())
      .filter(Boolean),
  );
}

/** Spark-only main-model default for allowlisted users when OPENAI_API_KEY is set. */
export function resolveSparkUserMainModelDefault(
  userId: string,
  env: NodeJS.ProcessEnv = process.env,
): { provider: string; modelId: string } | null {
  if (!parseSparkOpenAiUserIds(env).has(userId)) return null;
  const key = env.OPENAI_API_KEY?.trim();
  if (!key) return null;
  const modelId = env.SPARK_OPENAI_MODEL_ID?.trim() || SPARK_OPENAI_DEFAULT_MODEL_ID;
  return { provider: SPARK_OPENAI_PROVIDER, modelId };
}

export function sparkOperatorFundsProvider(
  userId: string,
  provider: string,
  env: NodeJS.ProcessEnv = process.env,
): boolean {
  const spark = resolveSparkUserMainModelDefault(userId, env);
  return Boolean(
    spark && canonicalPiProviderId(spark.provider) === canonicalPiProviderId(provider),
  );
}

export function sparkOperatorModelKey(
  userId: string,
  provider: string,
  env: NodeJS.ProcessEnv = process.env,
): string | undefined {
  if (!sparkOperatorFundsProvider(userId, provider, env)) return undefined;
  return env.OPENAI_API_KEY?.trim() || undefined;
}

export function sparkDeploymentDefaultsForUser(
  userId: string,
  defaults: DeploymentModelDefaults,
  env: NodeJS.ProcessEnv = process.env,
): DeploymentModelDefaults {
  const effectiveEnv = defaults.env ?? env;
  const sparkUserMain = resolveSparkUserMainModelDefault(userId, effectiveEnv);
  if (!sparkUserMain) return defaults;
  return { ...defaults, sparkUserMain, env: effectiveEnv };
}