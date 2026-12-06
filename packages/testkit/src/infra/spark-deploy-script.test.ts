import {
  copyFileSync,
  chmodSync,
  existsSync,
  globSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { spawnSync } from "node:child_process";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";

const repoSparkDeploy = path.resolve(import.meta.dirname, "../../../../infra/spark-deploy");
const script = path.join(repoSparkDeploy, "spark-deploy.sh");
const checkServices = path.join(repoSparkDeploy, "check-services.py");
const composeCheckServices = path.resolve(
  import.meta.dirname,
  "../../../../infra/compose/check-services.py",
);
const temporaryDirectories: string[] = [];

afterEach(() => {
  for (const directory of temporaryDirectories.splice(0)) {
    rmSync(directory, { recursive: true, force: true });
  }
});

function fixture() {
  const root = mkdtempSync(path.join(os.tmpdir(), "rakazo-spark-deploy-"));
  temporaryDirectories.push(root);
  const compose = path.join(root, "rakazo");
  mkdirSync(path.join(compose, "backups"), { recursive: true });
  mkdirSync(path.join(compose, "logs"), { recursive: true });
  writeFileSync(path.join(compose, ".env"), "RAKAZO_HOST=app.example.test\nPOSTGRES_USER=rakazo\n");
  writeFileSync(
    path.join(compose, "docker-compose.images.yml"),
    "name: rakazo\nservices:\n  postgres:\n    image: postgres:16\n",
  );
  writeFileSync(
    path.join(compose, "docker-compose.override.yml"),
    `services:
  api:
    image: ghcr.example.test/rakazo/app:spark-main-aaaaaaaaa
  worker:
    image: ghcr.example.test/rakazo/app:spark-main-aaaaaaaaa
  web:
    image: ghcr.example.test/rakazo/app:spark-main-aaaaaaaaa
  migrate:
    image: ghcr.example.test/rakazo/app:spark-main-aaaaaaaaa
    environment:
      RAKAZO_DEPLOYED_MIGRATIONS: "001_keep"
`,
  );
  const tokenFile = path.join(root, "ghcr-read.token");
  writeFileSync(tokenFile, "ghp_test_token_placeholder\n", { mode: 0o600 });
  const bin = path.join(root, "bin");
  mkdirSync(bin);
  const head = "bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb";
  const log = path.join(root, "commands.log");
  for (const [name, body] of [
    [
      "git",
      `#!/bin/bash
echo "git $*" >> "$COMMAND_LOG"
if [[ "$1" == ls-remote ]]; then echo "${head} refs/heads/spark/main"; exit 0; fi
if [[ "$1" == clone ]]; then mkdir -p "$4"; git --git-dir="$4" init -q; exit 0; fi
if [[ "$1" == --git-dir ]]; then
  shift
  dir="$1"; shift
  if [[ "$1" == fetch ]]; then exit 0; fi
  if [[ "$1" == merge-base ]]; then exit 0; fi
  if [[ "$1" == rev-parse ]]; then echo abcdefaaa; exit 0; fi
fi
exit 0
`,
    ],
    ["curl", '#!/bin/bash\nexit 0\n'],
    ["sudo", '#!/bin/bash\nexec "$@"\n'],
    [
      "docker",
      `#!/bin/bash
echo "docker $*" >> "$COMMAND_LOG"
if [[ "$*" == *" ps -a "* ]]; then
  printf '%s\\n' 'api|running|(healthy)' 'worker|running|(healthy)'
  exit 0
fi
exit 0
`,
    ],
    [
      "flock",
      "#!/bin/bash\nwhile [[ \"$1\" == -* ]]; do shift; done\n[[ \"$1\" =~ ^[0-9]+$ ]] && shift\nexit 0\n",
    ],
  ] as const) {
    const file = path.join(bin, name);
    writeFileSync(file, body);
    chmodSync(file, 0o755);
  }
  const config = path.join(root, "spark-deploy.env");
  writeFileSync(
    config,
    `SPARK_COMPOSE_DIR=${compose}
SPARK_IMAGE_REPO=ghcr.example.test/rakazo/app
SPARK_GIT_REMOTE=https://github.com/example/rakazo.git
SPARK_GHCR_TOKEN_FILE=${tokenFile}
SPARK_STATE_FILE=${compose}/.spark-deployed-sha
SPARK_DEPLOY_LOG=${compose}/logs/spark-deploy.log
SPARK_LOCK_FILE=${compose}/.spark-deploy.lock
SPARK_GIT_CACHE=${compose}/.git-cache
SPARK_BACKUP_DIR=${compose}/backups
`,
  );
  return { root, compose, config, log, head, tokenFile, bin };
}

function runDeploy(scriptPath: string, configPath: string, root: string, log: string, args: string[] = ["--dry-run"]) {
  return spawnSync("bash", [scriptPath, ...args], {
    encoding: "utf8",
    env: {
      ...process.env,
      PATH: `${path.join(root, "bin")}:${process.env.PATH}`,
      SPARK_DEPLOY_CONFIG: configPath,
      COMMAND_LOG: log,
    },
  });
}

describe("spark-deploy.sh", () => {
  it("ships the same check-services helper as infra/compose", () => {
    expect(readFileSync(checkServices, "utf8").trimEnd()).toBe(
      readFileSync(composeCheckServices, "utf8").trimEnd(),
    );
  });

  it("passes shellcheck", () => {
    const shellcheck = spawnSync("shellcheck", ["-x", "-S", "warning", script], {
      encoding: "utf8",
    });
    if (shellcheck.error && (shellcheck.error as NodeJS.ErrnoException).code === "ENOENT") {
      expect.fail("shellcheck is required for this test");
    }
    expect(shellcheck.status, shellcheck.stderr || shellcheck.stdout).toBe(0);
  });

  it("dry-run prints planned backup, migrate, and up steps", () => {
    const f = fixture();
    const result = runDeploy(script, f.config, f.root, f.log);
    expect(result.status).toBe(0);
    expect(result.stdout.trim()).toBe("");
    const output = result.stderr;
    expect(output).toContain("DRY-RUN:");
    expect(output).toContain("helpers present");
    expect(output).toContain("pg_dump");
    expect(output).toContain("RAKAZO_DEPLOYED_MIGRATIONS=001_keep");
    expect(output).toContain("up -d --pull never api worker web");
    expect(output).toContain(`spark-main-${f.head.slice(0, 9)}`);
  });

  it("dry-run uses a single-line override backup path in the rollback plan", () => {
    const f = fixture();
    const result = runDeploy(script, f.config, f.root, f.log);
    expect(result.status).toBe(0);
    const overrideBackup = `${f.compose}/backups/pre-${f.head.slice(0, 7)}-`;
    expect(result.stderr).not.toMatch(/restoring[^\n]*DRY-RUN:/);
    expect(result.stderr).toMatch(
      new RegExp(
        `write ${f.compose.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}/rollback-${f.head.slice(0, 7)}\\.sh restoring ${overrideBackup.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}[0-9]{8}T[0-9]{6}Z\\.override\\.yml`,
      ),
    );
  });

  it("mocked deploy writes a rollback script that points at the saved override backup", () => {
    const f = fixture();
    writeFileSync(
      path.join(f.bin, "python3"),
      `#!/bin/bash
if [[ "$1" == *check-services.py* ]]; then exit 0; fi
exec /usr/bin/python3 "$@"
`,
      { mode: 0o755 },
    );
    const result = runDeploy(script, f.config, f.root, f.log, []);
    expect(result.status).toBe(0);
    const rollbackScripts = globSync(path.join(f.compose, "rollback-*.sh"));
    expect(rollbackScripts).toHaveLength(1);
    const rollback = readFileSync(rollbackScripts[0]!, "utf8");
    const backupMatch = rollback.match(/^cp "([^"]+)" docker-compose\.override\.yml$/m);
    expect(backupMatch).not.toBeNull();
    const backupPath = backupMatch![1]!;
    expect(backupPath).toMatch(/\/backups\/pre-[0-9a-f]{7}-\d{8}T\d{6}Z\.override\.yml$/);
    expect(existsSync(backupPath)).toBe(true);
    expect(backupPath).not.toContain("DRY-RUN:");
  });

  it("resolves check-services.py beside an installed script layout", () => {
    const f = fixture();
    const install = path.join(f.root, "usr", "local", "lib", "rakazo");
    mkdirSync(install, { recursive: true });
    const installedScript = path.join(install, "spark-deploy.sh");
    const installedCheck = path.join(install, "check-services.py");
    copyFileSync(script, installedScript);
    copyFileSync(checkServices, installedCheck);
    chmodSync(installedScript, 0o755);
    chmodSync(installedCheck, 0o755);
    const result = runDeploy(installedScript, f.config, f.root, f.log);
    expect(result.status).toBe(0);
    expect(`${result.stdout}\n${result.stderr}`).toContain("helpers present");
  });

  it("fails dry-run when check-services.py is missing from the install dir", () => {
    const f = fixture();
    const install = path.join(f.root, "usr", "local", "lib", "rakazo");
    mkdirSync(install, { recursive: true });
    const installedScript = path.join(install, "spark-deploy.sh");
    copyFileSync(script, installedScript);
    chmodSync(installedScript, 0o755);
    const result = runDeploy(installedScript, f.config, f.root, f.log);
    expect(result.status).toBe(1);
    expect(result.stderr).toContain("check-services.py");
  });

  it("fails when SPARK_COMPOSE_DIR is unset in config", () => {
    const f = fixture();
    writeFileSync(
      f.config,
      `SPARK_GHCR_TOKEN_FILE=${f.tokenFile}
SPARK_IMAGE_REPO=ghcr.example.test/rakazo/app
`,
    );
    const result = runDeploy(script, f.config, f.root, f.log);
    expect(result.status).toBe(1);
    expect(result.stderr).toContain("SPARK_COMPOSE_DIR");
  });

  it("refuses unknown CLI flags", () => {
    const result = spawnSync("bash", [script, "--force"], { encoding: "utf8" });
    expect(result.status).toBe(2);
  });
});