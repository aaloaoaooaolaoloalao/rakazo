import { sparkProductEnabled } from "./spark-product.js";

export const SPARK_PRODUCT_ORIGIN = "https://sparkai-agents.vercel.app";
export const SPARK_SUPPORT_URL = `${SPARK_PRODUCT_ORIGIN}/support`;
export const SPARK_SUPPORT_EMAIL = "alonshellywork@gmail.com";

const RAKAZO_PRODUCT_ORIGIN = "https://rakazo.com";

/** User-visible site origin for docs, legal links, and HTTP referers. */
export function productSiteOrigin(env: NodeJS.ProcessEnv = process.env): string {
  return sparkProductEnabled(env) ? SPARK_PRODUCT_ORIGIN : RAKAZO_PRODUCT_ORIGIN;
}

/** Where people report bugs or contact support. */
export function productSupportUrl(env: NodeJS.ProcessEnv = process.env): string {
  return sparkProductEnabled(env) ? SPARK_SUPPORT_URL : `${RAKAZO_PRODUCT_ORIGIN}/support/`;
}

export function productSupportEmail(env: NodeJS.ProcessEnv = process.env): string {
  return sparkProductEnabled(env) ? SPARK_SUPPORT_EMAIL : "support@rakazo.com";
}

export function productSecurityEmail(env: NodeJS.ProcessEnv = process.env): string {
  return sparkProductEnabled(env) ? SPARK_SUPPORT_EMAIL : "security@rakazo.com";
}

export function productPrivacyUrl(env: NodeJS.ProcessEnv = process.env): string {
  return `${productSiteOrigin(env)}/privacy/`;
}

export function productTermsUrl(env: NodeJS.ProcessEnv = process.env): string {
  return `${productSiteOrigin(env)}/terms/`;
}

export function productSelfHostGuideUrl(env: NodeJS.ProcessEnv = process.env): string {
  if (sparkProductEnabled(env)) return productSupportUrl(env);
  return `${RAKAZO_PRODUCT_ORIGIN}/docs/self-host`;
}

export function productSelfHostUpgradeGuideUrl(env: NodeJS.ProcessEnv = process.env): string {
  if (sparkProductEnabled(env)) return productSupportUrl(env);
  return `${RAKAZO_PRODUCT_ORIGIN}/docs/self-host-upgrading/`;
}

export function productSandboxSetupHelpUrl(env: NodeJS.ProcessEnv = process.env): string {
  if (sparkProductEnabled(env)) return productSupportUrl(env);
  return "https://github.com/elie222/rakazo/blob/main/docs/self-host-sandbox-providers.md";
}

export function productSidebarDocsUrl(env: NodeJS.ProcessEnv = process.env): string {
  if (sparkProductEnabled(env)) return productSupportUrl(env);
  return "https://github.com/elie222/rakazo/blob/main/docs/self-host.md";
}

/** Markdown doc pages the SparkAI skill links for web_fetch. */
export function productDocMarkdownUrl(slug: string, env: NodeJS.ProcessEnv = process.env): string {
  const base = productSiteOrigin(env);
  const normalized = slug.replace(/^\/+|\/+$/g, "").replace(/\.md$/, "");
  if (!normalized || normalized === "getting-started") return `${base}/docs.md`;
  return `${base}/docs/${normalized}.md`;
}

export function productTroubleshootingUrl(
  fragment?: string,
  env: NodeJS.ProcessEnv = process.env,
): string {
  if (sparkProductEnabled(env)) {
    return fragment ? `${productSupportUrl(env)}#${fragment}` : productSupportUrl(env);
  }
  const base = `${RAKAZO_PRODUCT_ORIGIN}/docs/troubleshooting/`;
  return fragment ? `${base}#${fragment}` : base;
}

export function productIntegrationPageUrl(slug: string, env: NodeJS.ProcessEnv = process.env): string {
  if (sparkProductEnabled(env)) return `${productSupportUrl(env)}`;
  return `https://rakazo.com/integrations/${slug}/`;
}

export function productPluginSubmitUrl(env: NodeJS.ProcessEnv = process.env): string {
  if (sparkProductEnabled(env)) return productSupportUrl(env);
  return "https://rakazo.com/plugins/submit/";
}

export function productBotApiDocsUrl(env: NodeJS.ProcessEnv = process.env): string {
  if (sparkProductEnabled(env)) return productSupportUrl(env);
  return "https://rakazo.com/docs/bot-api/";
}

export function productDiagnosticsHeading(env: NodeJS.ProcessEnv = process.env): string {
  return sparkProductEnabled(env) ? "## SparkAI diagnostics" : "## Rakazo diagnostics";
}

export function productDiagnosticsSupportLine(env: NodeJS.ProcessEnv = process.env): string {
  if (sparkProductEnabled(env)) {
    return `Send this report to ${SPARK_SUPPORT_EMAIL} or ${SPARK_SUPPORT_URL}.`;
  }
  return "Attach this report to a self-host issue on GitHub (see self-hosting docs).";
}

export function productWebUserAgent(env: NodeJS.ProcessEnv = process.env): string {
  if (sparkProductEnabled(env)) {
    return `SparkAI/0.1 (+${SPARK_PRODUCT_ORIGIN})`;
  }
  return "Rakazo/0.1 (+https://github.com/elie222/rakazo)";
}

export function productWebToolsUserAgent(env: NodeJS.ProcessEnv = process.env): string {
  return `${productWebUserAgent(env)}; web tools`;
}

/** Shown in the built-in SparkAI skill when describing the product. */
export function productSkillSourceNote(env: NodeJS.ProcessEnv = process.env): string {
  if (sparkProductEnabled(env)) {
    return `For bugs and product feedback, contact ${SPARK_SUPPORT_EMAIL} or ${SPARK_SUPPORT_URL}. Do not open issues on upstream Rakazo or GitHub.`;
  }
  return "SparkAI is open source; its code is at github.com/elie222/rakazo.";
}

export function productOpenRouterReferer(env: NodeJS.ProcessEnv = process.env): string {
  return productSiteOrigin(env);
}