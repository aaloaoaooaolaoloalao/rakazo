import { afterEach, describe, expect, it, vi } from "vitest";
import { SPARK_GLM_FLASH_ID } from "./spark-model-overrides.js";
import {
  deploymentModelRole,
  selectConfiguredModel,
} from "./models/model-roles.js";
import {
  parseSparkOpenAiUserIds,
  resolveSparkUserMainModelDefault,
  sparkDeploymentDefaultsForUser,
  sparkOperatorModelKey,
  SPARK_OPENAI_DEFAULT_MODEL_ID,
} from "./spark-openai-allowlist.js";
import { resolveDeploymentModel } from "./models/deployment-model.js";

const allowlisted = "user-alon";
const other = "user-other";

const mistralDeployment = {
  provider: "mistral",
  modelId: SPARK_GLM_FLASH_ID,
};

function sparkMistralEnv(overrides: NodeJS.ProcessEnv = {}) {
  return {
    DEFAULT_MODEL_PROVIDER: "mistral",
    DEFAULT_MODEL_ID: SPARK_GLM_FLASH_ID,
    MISTRAL_API_KEY: "mistral-deployment-key",
    SPARK_OPENAI_USER_IDS: allowlisted,
    OPENAI_API_KEY: "openai-deployment-key",
    ...overrides,
  };
}

afterEach(() => vi.unstubAllEnvs());

describe("spark openai allowlist", () => {
  it("parses comma-separated user ids", () => {
    expect(parseSparkOpenAiUserIds({ SPARK_OPENAI_USER_IDS: " a , b,, " })).toEqual(
      new Set(["a", "b"]),
    );
  });

  it("returns openai for allowlisted users when the key is set", () => {
    const env = sparkMistralEnv();
    expect(resolveSparkUserMainModelDefault(allowlisted, env)).toEqual({
      provider: "openai",
      modelId: SPARK_OPENAI_DEFAULT_MODEL_ID,
    });
    expect(resolveSparkUserMainModelDefault(other, env)).toBeNull();
  });

  it("falls back when OPENAI_API_KEY is missing", () => {
    const env = sparkMistralEnv({ OPENAI_API_KEY: undefined });
    expect(resolveSparkUserMainModelDefault(allowlisted, env)).toBeNull();
    const defaults = sparkDeploymentDefaultsForUser(allowlisted, {
      deployment: resolveDeploymentModel(env),
      env,
    });
    expect(deploymentModelRole("main", defaults).primary).toEqual(mistralDeployment);
  });

  it("honors SPARK_OPENAI_MODEL_ID", () => {
    const env = sparkMistralEnv({ SPARK_OPENAI_MODEL_ID: "gpt-custom" });
    expect(resolveSparkUserMainModelDefault(allowlisted, env)?.modelId).toBe("gpt-custom");
  });

  it("selects openai for allowlisted users and mistral for everyone else", () => {
    const env = sparkMistralEnv();
    const deployment = resolveDeploymentModel(env);
    const allowlistedDefaults = sparkDeploymentDefaultsForUser(allowlisted, {
      settings: null,
      deployment,
      env,
    });
    const otherDefaults = sparkDeploymentDefaultsForUser(other, {
      settings: null,
      deployment,
      env,
    });
    expect(selectConfiguredModel({ override: null, overrideCredential: null, main: null, defaults: allowlistedDefaults })).toEqual(
      expect.objectContaining({ provider: "openai", id: SPARK_OPENAI_DEFAULT_MODEL_ID }),
    );
    expect(selectConfiguredModel({ override: null, overrideCredential: null, main: null, defaults: otherDefaults })).toEqual(
      expect.objectContaining({ provider: "mistral", id: SPARK_GLM_FLASH_ID }),
    );
  });

  it("keeps a bot model pin ahead of the spark default", () => {
    const env = sparkMistralEnv();
    const defaults = sparkDeploymentDefaultsForUser(allowlisted, {
      settings: null,
      deployment: resolveDeploymentModel(env),
      env,
    });
    const selected = selectConfiguredModel({
      override: { modelProvider: "mistral", modelId: SPARK_GLM_FLASH_ID, thinkingLevel: null },
      overrideCredential: null,
      hostedProvider: "mistral",
      main: null,
      defaults,
    });
    expect(selected).toEqual(
      expect.objectContaining({ provider: "mistral", id: SPARK_GLM_FLASH_ID }),
    );
  });

  it("resolves the spark operator key only for allowlisted openai runs", () => {
    const env = sparkMistralEnv();
    expect(sparkOperatorModelKey(allowlisted, "openai", env)).toBe("openai-deployment-key");
    expect(sparkOperatorModelKey(other, "openai", env)).toBeUndefined();
    expect(sparkOperatorModelKey(allowlisted, "mistral", env)).toBeUndefined();
  });
});