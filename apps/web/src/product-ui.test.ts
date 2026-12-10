import { afterEach, expect, it, vi } from "vitest";
import { showOrganizations } from "./product-ui";

afterEach(() => {
  vi.unstubAllEnvs();
});

it("hides organizations only in the SparkAI build", () => {
  vi.stubEnv("SPARK", "");
  vi.stubEnv("VITE_SPARK", "");
  expect(showOrganizations()).toBe(true);
  vi.stubEnv("SPARK", "1");
  expect(showOrganizations()).toBe(false);
});
