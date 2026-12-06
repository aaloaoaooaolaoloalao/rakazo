import { sparkProductEnabled } from "./env.js";

const SPARK_ORIGIN = "https://sparkai-agents.vercel.app";
const RAKAZO_ORIGIN = "https://rakazo.com";

function origin(env: NodeJS.ProcessEnv = process.env): string {
  return sparkProductEnabled(env) ? SPARK_ORIGIN : RAKAZO_ORIGIN;
}

export function productPrivacyUrl(env: NodeJS.ProcessEnv = process.env): string {
  return `${origin(env)}/privacy/`;
}

export function productSelfHostUrl(env: NodeJS.ProcessEnv = process.env): string {
  if (sparkProductEnabled(env)) return `${SPARK_ORIGIN}/support`;
  return `${RAKAZO_ORIGIN}/docs/self-host`;
}

export function productPluginSubmitUrl(env: NodeJS.ProcessEnv = process.env): string {
  if (sparkProductEnabled(env)) return `${SPARK_ORIGIN}/support`;
  return `${RAKAZO_ORIGIN}/plugins/submit/`;
}

export function productIntegrationPageUrl(slug: string, env: NodeJS.ProcessEnv = process.env): string {
  if (sparkProductEnabled(env)) return `${SPARK_ORIGIN}/support`;
  return `${RAKAZO_ORIGIN}/integrations/${slug}/`;
}