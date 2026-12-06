import { afterEach, describe, expect, it, vi } from "vitest";
import {
  productDocMarkdownUrl,
  productSkillSourceNote,
  productSupportUrl,
  productTroubleshootingUrl,
  SPARK_SUPPORT_EMAIL,
  SPARK_SUPPORT_URL,
} from "./spark-product-urls.js";

describe("spark product URLs", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("uses SparkAI support when SPARK is enabled", () => {
    vi.stubEnv("SPARK", "1");
    expect(productSupportUrl()).toBe(SPARK_SUPPORT_URL);
    expect(productTroubleshootingUrl("mcp-oauth-redirect-mismatch")).toBe(
      `${SPARK_SUPPORT_URL}#mcp-oauth-redirect-mismatch`,
    );
    expect(productDocMarkdownUrl("routines")).toBe(
      "https://sparkai-agents.vercel.app/docs/routines.md",
    );
    expect(productSkillSourceNote()).toContain(SPARK_SUPPORT_EMAIL);
    expect(productSkillSourceNote()).not.toContain("elie222/rakazo");
  });

  it("keeps upstream Rakazo URLs when SPARK is off", () => {
    vi.stubEnv("SPARK", "");
    expect(productSupportUrl()).toBe("https://rakazo.com/support/");
    expect(productDocMarkdownUrl("")).toBe("https://rakazo.com/docs.md");
    expect(productSkillSourceNote()).toContain("github.com/elie222/rakazo");
  });
});