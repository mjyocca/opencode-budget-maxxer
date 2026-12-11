#!/usr/bin/env node

// Pack into a fresh consumer and exercise the source exports without starting
// OpenCode or touching any user/service configuration. Requires npm and Bun.
import assert from "node:assert/strict";
import {
  mkdtempSync,
  mkdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const manifest = JSON.parse(readFileSync(join(root, "package.json"), "utf8"));
const temporary = mkdtempSync(join(tmpdir(), "budget-maxxer-package-"));

function run(command, args, cwd) {
  const result = spawnSync(command, args, {
    cwd,
    encoding: "utf8",
    timeout: 120_000,
    // Do not let a developer's module search path satisfy missing dependencies.
    env: { ...process.env, NODE_PATH: "" },
  });
  if (result.error) throw result.error;
  assert.equal(
    result.status,
    0,
    `${command} failed:\n${result.stdout}\n${result.stderr}`,
  );
  return result.stdout;
}

try {
  run("pnpm", ["pack", "--pack-destination", temporary], root);
  const tarball = join(
    temporary,
    `${manifest.name.replace(/^@/, "").replaceAll("/", "-")}-${manifest.version}.tgz`,
  );
  const entries = run("tar", ["-tzf", tarball], temporary).trim().split("\n");
  assert(entries.includes("package/src/index.ts"));
  assert(entries.includes("package/src/tui.tsx"));
  assert(entries.includes("package/src/rpc.ts"));
  assert(entries.includes("package/src/lib/core/constants.ts"));
  assert(!entries.some((entry) => /\/(?:dist|node_modules|tests|\.agents)\//.test(entry)));
  // V2 runtime must not ship retired dashboard scrapers or V1 auth wrappers.
  assert(!entries.some((entry) => /\/providers\/(?:opencode-go\/go\.auth|opencode-zen\/zen\.(?:api|auth)|copilot\/copilot\.(?:api|auth))\.ts$/.test(entry)));

  const consumer = join(temporary, "consumer");
  mkdirSync(consumer);
  writeFileSync(
    join(consumer, "package.json"),
    JSON.stringify({
      private: true,
      type: "module",
      dependencies: {
        [manifest.name]: `file:${tarball}`,
        "@opentui/core": manifest.devDependencies["@opentui/core"],
        "@opentui/solid": manifest.devDependencies["@opentui/solid"],
        "solid-js": manifest.devDependencies["solid-js"],
      },
    }),
  );
  run(
    "npm",
    ["install", "--ignore-scripts", "--no-audit", "--no-fund"],
    consumer,
  );
  writeFileSync(
    join(consumer, "smoke.tsx"),
    `
/** @jsxImportSource @opentui/solid */
import assert from "node:assert/strict";
import server from "${manifest.name}";
import tui from "${manifest.name}/tui";
import { BudgetRpc } from "${manifest.name}/rpc";
import { PluginContextProvider } from "@opencode/plugin/tui";
import { testRender } from "@opentui/solid";

assert.equal(server.id, "${manifest.name}");
assert.equal(tui.id, server.id);
assert.equal(BudgetRpc.id, server.id);
assert.equal(typeof server.setup, "function");

// Mock RPC for TUI sidebar
let snapshotRequested = false;
const mockRpc = {
  getSnapshot: async ({ sessionID }) => {
    snapshotRequested = true;
    return {
      revision: 1,
      sessionID,
      override: null,
      providers: [
        {
          providerID: "opencode-go",
          status: "ok",
          updatedAt: Date.now(),
          stale: false,
          error: null,
          data: { rolling5h: { usagePercent: 45, resetInSec: 3600 }, weekly: null, monthly: null },
        },
      ],
    };
  },
  events: { on: () => () => {} },
};

const tuiContext = {
  theme: { text: { base: "#ffffff", muted: "#888", feedback: { success: { base: "#00ff00" }, warning: { base: "#ffff00" }, error: { base: "#ff0000" } } } },
  ui: { slot(input) { claim = input; return () => {}; }, model: { current: () => ({ providerID: "opencode-go", modelID: "go-test" }) } },
  location: { directory: "/consumer" },
  data: { on: () => () => {}, location: { default: () => ({ directory: "/consumer" }) } },
  keymap: { layer: () => {} },
  client: { rpc: () => mockRpc },
};
let claim;
tui.setup(tuiContext);
assert.equal(claim.append, "sidebar.content");

const view = await testRender(
  () => <PluginContextProvider value={tuiContext}>{claim.render({ sessionID: "installed-package-smoke" })}</PluginContextProvider>,
  { width: 70, height: 8 },
);
try {
  await view.renderOnce();
  await new Promise(resolve => setTimeout(resolve, 10));
  await view.renderOnce();
  const frame = view.captureCharFrame();
  assert(frame.includes("Budget Maxxer"), "Should contain the title");
  assert(snapshotRequested, "Sidebar should request an initial RPC snapshot");
} finally {
  await view.dispose();
}
console.log("PASS: isolated package imports and headless sidebar rendering");
`,
  );
  const output = run(
    "bun",
    ["--preload", "@opentui/solid/preload", "smoke.tsx"],
    consumer,
  );
  process.stdout.write(output);
} finally {
  // Only remove the unique directory created by this invocation.
  rmSync(temporary, { recursive: true, force: true });
}
