#!/usr/bin/env node

import {
  copyFileSync,
  mkdtempSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const temporary = mkdtempSync(join(tmpdir(), "budget-maxxer-vhs-"));
const vhsImage = "ghcr.io/charmbracelet/vhs:v2.0.0";
const previews = ["go", "overview"];

function run(command, args, options = {}) {
  const result = spawnSync(command, args, {
    cwd: root,
    encoding: "utf8",
    timeout: 300_000,
    ...options,
  });
  if (result.error) throw result.error;
  if (result.status !== 0) {
    throw new Error(
      `${command} failed:\n${result.stdout ?? ""}\n${result.stderr ?? ""}`,
    );
  }
  return result.stdout ?? "";
}

function tapeFor(provider) {
  return `Output ${provider}.gif
Set FontSize 18
Set Columns 48
Set Rows 24
Set Padding 20
Set Theme "Catppuccin Mocha"
Set CursorBlink false
Hide
Type "bash -c 'cat ${provider}.ansi; sleep 60'"
Enter
Sleep 1s
Show
Screenshot ${provider}.png
Sleep 1s
Ctrl+C
Sleep 1s
`;
}

try {
  run("docker", ["info", "--format", "{{.ServerVersion}}"]);

  for (const preview of previews) {
    const frame = run("bun", [
      "--preload",
      "@opentui/solid/preload",
      "scripts/render-sidebar-preview.tsx",
      preview,
    ]);
    writeFileSync(join(temporary, `${preview}.ansi`), frame);
    writeFileSync(join(temporary, `${preview}.tape`), tapeFor(preview));

    run("docker", [
      "run",
      "--rm",
      "--volume",
      `${temporary}:/vhs`,
      vhsImage,
      `${preview}.tape`,
    ], { stdio: "inherit" });

    copyFileSync(
      join(temporary, `${preview}.png`),
      join(root, `docs/images/v2-${preview}-sidebar-preview.png`),
    );
  }
} catch (error) {
  const message = error instanceof Error ? error.message : String(error);
  if (message.includes("docker") && message.includes("failed")) {
    console.error("Docker is required; start Docker or Colima, then retry.");
  }
  console.error(message);
  process.exitCode = 1;
} finally {
  rmSync(temporary, { recursive: true, force: true });
}
