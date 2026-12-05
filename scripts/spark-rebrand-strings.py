#!/usr/bin/env python3
"""Replace user-visible Rakazo branding with SparkAI on spark branches."""
from __future__ import annotations

import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]

SKIP_LINE_FRAGMENTS = (
    "@rakazo/",
    "from \"@rakazo",
    "from '@rakazo",
    "RakazoDesktop",
    "rakazoDesktop",
    "readRakazo",
    "pickRakazo",
    "setRakazo",
    "RakazoBotExport",
    "RakazoSession",
    "RakazoWatch",
    "RakazoWidgets",
    "RakazoIntents",
    "RakazoNotifications",
    "RakazoPdf",
    "RakazoVoice",
    "RakazoPage",
    "Rakazo.icon",
    "Rakazo.exe",
    "application/x-rakazo",
    "rakazo-shell-",
    "rakazo:skip-waiting",
    "rakazo-linux-update",
    "rakazoScreen",
    "rakazo.com/releases",
    "/Applications/Rakazo.app",
    "Rakazo-1.2.3",
    "Rakazo-0.2.0",
    "elie222/rakazo",
    "rakazoPwa",
    "rakazo mark",
    "rakazo-mark",
    "rakazo-logo",
    "rakazo-wordmark",
    "rakazo-mascot",
    "rakazo-icon",
    "packages/auth/src/api-keys.ts",
    "identity-trust.test.ts",
    "plugin-submissions.test.ts",
    "agent-import.test.ts",
    "account-import.test.ts",
    "bot-access.tool-definition.ts:",
    "openapi.ts:",
    "bot-access/openai-compat",
    "team-chat-bridge.ts",
    "app-association.ts",
    "meeting-brand.ts",
    "diagnostics.ts",
    "with-app-intents.test",
    "with-apple-watch.test",
    "native-stack.test",
    "auto-update.test",
    "linux-update-signature",
    "compose-stack",
    "export-brand.ts",
    "mac-runtime.ts",
    "spark/brand.js",
    "SPARK.md",
    "docs/",
    "scripts/",
    "testkit/",
    "packages/contracts/",
    "packages/core/src/primitives/user-error",
    "packages/core/src/integrations/integration-catalog",
    "packages/adapters/src/tools/builtin-skills",
    "packages/adapters/src/computers/screens/agent-desktop-host-screen",
)

EXTENSIONS = {
    ".po",
    ".json",
    ".html",
    ".tsx",
    ".ts",
    ".astro",
    ".xml",
    ".md",
    ".swift",
    ".js",
    ".mjs",
    ".css",
    ".svg",
}

SKIP_DIRS = {
    "node_modules",
    ".git",
    "dist",
    "build",
    ".turbo",
    "coverage",
}


def should_skip_file(path: Path) -> bool:
    rel = path.relative_to(ROOT).as_posix()
    if any(part in SKIP_DIRS for part in path.parts):
        return True
    if path.suffix not in EXTENSIONS and path.name not in {"app.json", "Info.plist"}:
        return True
    return False


def should_skip_line(rel: str, line: str) -> bool:
    if "Rakazo" not in line and "rakazo" not in line:
        return True
    if any(fragment in line or fragment in rel for fragment in SKIP_LINE_FRAGMENTS):
        return True
    if re.search(r"import\s+type\s+.*Rakazo", line):
        return True
    if re.search(r"\btype\s+Rakazo", line):
        return True
    return False


def transform_line(line: str) -> str:
    return re.sub(r"\bRakazo\b", "SparkAI", line)


def process_file(path: Path) -> bool:
    rel = path.relative_to(ROOT).as_posix()
    original = path.read_text(encoding="utf-8")
    lines = original.splitlines(keepends=True)
    changed = False
    new_lines: list[str] = []
    for line in lines:
        if should_skip_line(rel, line):
            new_lines.append(line)
            continue
        next_line = transform_line(line)
        if next_line != line:
            changed = True
        new_lines.append(next_line)
    if changed:
        path.write_text("".join(new_lines), encoding="utf-8")
    return changed


def main() -> int:
    targets = [
        ROOT / "apps" / "web",
        ROOT / "apps" / "mobile",
        ROOT / "apps" / "api",
        ROOT / "apps" / "desktop",
        ROOT / "apps" / "www",
        ROOT / "packages" / "auth",
        ROOT / "packages" / "i18n",
        ROOT / "packages" / "ui-web",
        ROOT / "packages" / "page-kit",
    ]
    changed_files: list[str] = []
    for base in targets:
        if not base.exists():
            continue
        for path in base.rglob("*"):
            if not path.is_file() or should_skip_file(path):
                continue
            if process_file(path):
                changed_files.append(path.relative_to(ROOT).as_posix())
    print(f"Updated {len(changed_files)} files")
    for name in sorted(changed_files)[:80]:
        print(name)
    if len(changed_files) > 80:
        print(f"... and {len(changed_files) - 80} more")
    return 0


if __name__ == "__main__":
    sys.exit(main())