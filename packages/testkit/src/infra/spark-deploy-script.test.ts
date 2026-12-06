import { execFileSync, spawnSync } from "node:child_process";
import { chmodSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";

const script = path.resolve(import.meta.dirname, "../../../../infra/spark-deploy/spark-deploy.sh");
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
    ["docker", '#!/bin/bash\necho "docker $*" >> "$COMMAND_LOG"\nexit 0\n'],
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
SPARK_STATE_FILE=${compose}/.spark-deployed-sha
SPARK_DEPLOY_LOG=${compose}/logs/spark-deploy.log
SPARK_LOCK_FILE=${compose}/.spark-deploy.lock
SPARK_GIT_CACHE=${compose}/.git-cache
SPARK_BACKUP_DIR=${compose}/backups
`,
  );
  return { root, compose, config, log, head };
}

describe("spark-deploy.sh", () => {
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
    const result = spawnSync("bash", [script, "--dry-run"], {
      encoding: "utf8",
      env: {
        ...process.env,
        PATH: `${path.join(f.root, "bin")}:${process.env.PATH}`,
        SPARK_DEPLOY_CONFIG: f.config,
        COMMAND_LOG: f.log,
      },
    });
    expect(result.status).toBe(0);
    const output = `${result.stdout}\n${result.stderr}`;
    expect(output).toContain("DRY-RUN:");
    expect(output).toContain("pg_dump");
    expect(output).toContain("RAKAZO_DEPLOYED_MIGRATIONS=001_keep");
    expect(output).toContain("up -d --pull never api worker web");
    expect(output).toContain(`spark-main-${f.head.slice(0, 9)}`);
  });

  it("refuses unknown CLI flags", () => {
    const result = spawnSync("bash", [script, "--force"], { encoding: "utf8" });
    expect(result.status).toBe(2);
  });
});