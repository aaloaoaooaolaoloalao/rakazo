import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { parse } from "yaml";

const workflowsDir = path.resolve(import.meta.dirname, "../../../.github/workflows");
const workflowText = readFileSync(
  path.join(workflowsDir, "publish-spark-server-image.yml"),
  "utf8",
);
const ciText = readFileSync(path.join(workflowsDir, "ci.yml"), "utf8");

const workflow = parse(workflowText) as {
  on: { push?: { branches?: string[] }; workflow_dispatch?: { inputs?: Record<string, unknown> } };
  permissions: Record<string, string>;
  jobs: {
    "build-app": {
      permissions?: Record<string, string>;
      steps: Array<{ uses?: string; with?: Record<string, unknown> }>;
    };
  };
};

describe("publish-spark-server-image workflow", () => {
  it("runs on spark/main push, manual dispatch, and grants packages write", () => {
    expect(workflow.on.push?.branches).toEqual(["spark/main"]);
    expect(workflow.on.workflow_dispatch?.inputs?.ref).toBeDefined();
    expect(workflowText).toContain("workflow_dispatch");
    expect(workflow.permissions.packages).toBe("write");
    expect(workflow.jobs["build-app"].permissions?.packages).toBe("write");
    expect(workflowText).toContain("secrets.GITHUB_TOKEN");
    expect(workflowText).not.toContain("refs/heads/main");
  });

  it("does not hook spark/main into main CI deploy or image publish", () => {
    expect(ciText).toContain("github.ref == 'refs/heads/main'");
    expect(ciText).not.toContain("spark/main");
    expect(workflowText).toContain("spark-main-${sha9}");
    expect(workflowText).toContain("spark-main-latest");
    expect(workflowText).toContain("infra/compose/Dockerfile");
  });

  it("pins third-party actions to commits", () => {
    for (const match of workflowText.matchAll(/uses:\s+([^\s#]+)/g)) {
      const action = match[1] ?? "";
      if (action.startsWith("./")) continue;
      expect(action, action).toMatch(/@[0-9a-f]{40}$/);
    }
  });
});