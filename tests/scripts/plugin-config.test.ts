import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  chmodSync, existsSync, lstatSync, mkdirSync, mkdtempSync, readFileSync,
  readdirSync, rmSync, statSync, symlinkSync, writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, relative, resolve } from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath, pathToFileURL } from "node:url";
import { parse } from "comment-json";
import {
  configDirectory, configFile, diagnostics, register, workspace,
} from "../../scripts/plugin-config.mjs";

const script = fileURLToPath(new URL("../../scripts/plugin-config.mjs", import.meta.url));
let directory: string;
let config: string;

function write(value: unknown) {
  writeFileSync(config, JSON.stringify(value, null, 2));
}

function read() {
  return parse(readFileSync(config, "utf8")) as any;
}

function cli(args: string[], shell?: string) {
  return spawnSync(
    shell ? "bash" : process.execPath,
    shell ? [resolve(workspace, `scripts/${shell}.sh`), ...args] : [script, ...args],
    {
      cwd: directory,
      encoding: "utf8",
      env: {
        ...process.env,
        HOME: directory,
        USERPROFILE: directory,
        OPENCODE_CONFIG_DIR: join(directory, "config"),
        XDG_CONFIG_HOME: join(directory, "xdg"),
      },
    },
  );
}

beforeEach(() => {
  directory = mkdtempSync(join(tmpdir(), "budget-registration-"));
  config = join(directory, "opencode.jsonc");
});

afterEach(() => {
  rmSync(directory, { recursive: true, force: true });
});

describe("V2 config paths", () => {
  it("uses the documented user path, including on macOS, without APPDATA fallbacks", () => {
    expect(configDirectory({ HOME: directory, APPDATA: join(directory, "roaming") }))
      .toBe(join(directory, ".config", "opencode"));
    expect(configDirectory({ USERPROFILE: directory }))
      .toBe(join(directory, ".config", "opencode"));
  });

  it("honors explicit config-dir and XDG overrides in that order", () => {
    expect(configDirectory({
      HOME: directory, OPENCODE_CONFIG_DIR: "~/custom", XDG_CONFIG_HOME: "/ignored",
    })).toBe(join(directory, "custom"));
    expect(configDirectory({ HOME: directory, XDG_CONFIG_HOME: join(directory, "xdg") }))
      .toBe(join(directory, "xdg", "opencode"));
  });

  it("uses an existing JSON file or creates a JSONC file in the chosen directory", () => {
    const env = { OPENCODE_CONFIG_DIR: directory };
    expect(configFile(undefined, env)).toBe(config);
    writeFileSync(join(directory, "opencode.json"), "{}");
    expect(configFile(undefined, env)).toBe(join(directory, "opencode.json"));
  });

  it("refuses ambiguous default configs without changing either file", () => {
    write({});
    writeFileSync(join(directory, "opencode.json"), '{"model":"keep"}');
    expect(() => configFile(undefined, { OPENCODE_CONFIG_DIR: directory }))
      .toThrow("Both opencode.json and opencode.jsonc");
    expect(configFile(config, { OPENCODE_CONFIG_DIR: directory })).toBe(config);
    expect(readFileSync(join(directory, "opencode.json"), "utf8")).toContain("keep");
  });

  it.each(["tui.json", "cli.json", "service.json", "config.yaml"])(
    "refuses a terminal/service/non-JSON target: %s", name => {
      expect(() => configFile(join(directory, name))).toThrow("--config");
    },
  );
});

describe("V2 registration", () => {
  it("creates one absolute directory registration with a schema", () => {
    expect(register("install", config)).toBe(true);
    expect(read()).toEqual({
      $schema: "https://opencode.ai/config.json",
      plugins: [workspace],
    });
    expect(existsSync(join(directory, "tui.json"))).toBe(false);
    expect(existsSync(join(directory, "cli.json"))).toBe(false);
  });

  it("is byte-for-byte idempotent on a second install and after uninstall", () => {
    register("install", config);
    const first = readFileSync(config, "utf8");
    expect(register("install", config)).toBe(false);
    expect(readFileSync(config, "utf8")).toBe(first);
    expect(register("uninstall", config)).toBe(true);
    const removed = readFileSync(config, "utf8");
    expect(read().plugins).toEqual([]);
    expect(register("uninstall", config)).toBe(false);
    expect(readFileSync(config, "utf8")).toBe(removed);
  });

  it("preserves comments, URLs, other settings, and plugin order", () => {
    writeFileSync(config, `{
      // My model
      "model": "keep/model",
      "plugins": [
        // Before plugin
        "before",
        // Local settings
        { "package": ${JSON.stringify(workspace)}, "options": {
          // Keep this option
          "url": "https://example.com/a//b",
        } },
        // After plugin
        "after",
      ],
      "providers": { "keep": { "settings": { "baseURL": "https://keep.example" } } }
    }`);
    const before = readFileSync(config, "utf8");
    expect(register("install", config)).toBe(false);
    expect(readFileSync(config, "utf8")).toBe(before);
    expect(register("uninstall", config)).toBe(true);
    const output = readFileSync(config, "utf8");
    expect(output).toContain("// My model");
    expect(output).toContain("// Before plugin");
    expect(output).toContain("// After plugin");
    expect(read().plugins).toEqual(["before", "after"]);
    expect(read().providers.keep.settings.baseURL).toBe("https://keep.example");
  });

  it("migrates a legacy-only list without hiding unrelated plugins or options", () => {
    writeFileSync(config, `{
      // Keep registration notes
      "plugin": [
        // Other plugin
        ["other-package", { "enabled": true }],
        // Our checkout
        [${JSON.stringify(join(workspace, "dist/index.js"))}, {
          // Plugin option
          "compact": true
        }]
      ],
      "model": "keep/model"
    }`);
    register("install", config);
    expect(read()).toEqual({
      plugins: [
        { package: "other-package", options: { enabled: true } },
        { package: workspace, options: { compact: true } },
      ],
      model: "keep/model",
    });
    const output = readFileSync(config, "utf8");
    for (const comment of ["Keep registration notes", "Other plugin", "Our checkout", "Plugin option"]) {
      expect(output).toContain(comment);
    }
    expect(register("install", config)).toBe(false);
  });

  it("does not overwrite two nonempty legacy/native lists", () => {
    write({ plugin: ["legacy-other"], plugins: ["native-other"] });
    const before = readFileSync(config, "utf8");
    expect(() => register("install", config)).toThrow("reconcile the lists");
    expect(readFileSync(config, "utf8")).toBe(before);
  });

  it("does not reactivate legacy entries hidden by an explicitly empty native list", () => {
    write({ plugin: ["legacy-other"], plugins: [] });
    const before = readFileSync(config, "utf8");
    expect(() => register("install", config)).toThrow("reconcile the lists");
    expect(readFileSync(config, "utf8")).toBe(before);
  });

  it("preserves comments inside a normalized native options entry", () => {
    writeFileSync(config, `{
      "plugins": [{
        // Package path
        "package": ${JSON.stringify(join(workspace, "dist/index.js"))},
        // Options field
        "options": { "compact": true }
      }]
    }`);
    register("install", config);
    const output = readFileSync(config, "utf8");
    expect(output).toContain("// Package path");
    expect(output).toContain("// Options field");
    expect(read().plugins[0]).toEqual({
      package: workspace, options: { compact: true },
    });
  });

  it("normalizes relative paths/file URLs and deduplicates while retaining options", () => {
    const local = relative(directory, workspace);
    write({ plugins: [
      "before",
      { package: pathToFileURL(join(workspace, "dist/index.js")).href, options: { compact: true } },
      local.startsWith(".") ? local : `./${local}`,
      "after",
    ] });
    register("install", config);
    expect(read().plugins).toEqual([
      "before", { package: workspace, options: { compact: true } }, "after",
    ]);
  });

  it("refuses conflicting duplicate options without modifying the file", () => {
    write({ plugins: [
      { package: workspace, options: { compact: true } },
      { package: join(workspace, "dist/index.js"), options: { compact: false } },
    ] });
    const before = readFileSync(config, "utf8");
    expect(() => register("install", config)).toThrow("different options");
    expect(readFileSync(config, "utf8")).toBe(before);
  });

  it("does not remove npm versions, similarly named paths, or disable rules", () => {
    const other = ["opencode-budget-maxxer", "opencode-budget-maxxer@1.2.0",
      `${workspace}-other`, "-opencode-budget-maxxer"];
    write({ plugins: [...other, workspace] });
    register("uninstall", config);
    expect(read().plugins).toEqual(other);
  });

  it("uninstalls only this checkout from both fields and leaves terminal configs alone", () => {
    const legacy = join(directory, "tui.json");
    const terminal = join(directory, "cli.json");
    writeFileSync(legacy, JSON.stringify([workspace]));
    writeFileSync(terminal, JSON.stringify({ plugins: [workspace] }));
    write({ plugins: [workspace, "other"], plugin: [join(workspace, "dist/index.js"), "legacy-other"] });
    register("uninstall", config);
    expect(read()).toEqual({ plugins: ["other"], plugin: ["legacy-other"] });
    expect(JSON.parse(readFileSync(legacy, "utf8"))).toEqual([workspace]);
    expect(JSON.parse(readFileSync(terminal, "utf8"))).toEqual({ plugins: [workspace] });
    expect(existsSync(workspace)).toBe(true);
  });

  it("does not create directories or config files for a missing uninstall", () => {
    const missing = join(directory, "absent", "opencode.jsonc");
    expect(register("uninstall", missing)).toBe(false);
    expect(existsSync(dirname(missing))).toBe(false);
  });

  it.each(["{ invalid", "[]", "null", '"string"', '{"plugins":{}}', '{"plugin":null}'])(
    "fails closed on invalid config: %s", content => {
      writeFileSync(config, content);
      expect(() => register("install", config)).toThrow();
      expect(readFileSync(config, "utf8")).toBe(content);
    },
  );

  it("does not drop unsupported legacy tuple members", () => {
    write({ plugin: [["other", {}, "unexpected"]] });
    const before = readFileSync(config, "utf8");
    expect(() => register("install", config)).toThrow("Unsupported plugin entry");
    expect(readFileSync(config, "utf8")).toBe(before);
  });

  it.skipIf(process.platform === "win32")("preserves config symlinks and permissions", () => {
    const target = join(directory, "actual.jsonc");
    writeFileSync(target, '{"plugins":[]}');
    chmodSync(target, 0o640);
    symlinkSync(target, config);
    register("install", config);
    expect(lstatSync(config).isSymbolicLink()).toBe(true);
    expect(statSync(target).mode & 0o777).toBe(0o640);
    expect(JSON.parse(readFileSync(target, "utf8")).plugins).toEqual([workspace]);
    expect(readdirSync(directory).sort()).toEqual(["actual.jsonc", "opencode.jsonc"]);
  });
});

describe("installer entrypoints", () => {
  it("registers correctly even when called from another working directory", () => {
    const result = cli(["install", "--config", config]);
    expect(result.status, result.stderr).toBe(0);
    expect(read().plugins).toEqual([workspace]);
    expect(result.stdout).toContain("/reload");
  });

  it.skipIf(process.platform === "win32")("can be invoked through a symlink without silently skipping registration", () => {
    const linkedScript = join(directory, "register.mjs");
    symlinkSync(script, linkedScript);
    const result = spawnSync(process.execPath, [
      linkedScript, "install", "--config", config,
    ], { cwd: directory, encoding: "utf8" });
    expect(result.status, result.stderr).toBe(0);
    expect(read().plugins).toEqual([workspace]);
  });

  it("prints absolute native inline config without writing any files", () => {
    const result = cli(["inline"]);
    expect(result.status, result.stderr).toBe(0);
    expect(JSON.parse(result.stdout)).toEqual({
      $schema: "https://opencode.ai/config.json",
      plugins: [workspace],
    });
    expect(readdirSync(directory)).toEqual([]);
  });

  it("runs the package install/uninstall aliases against an explicit temporary config", () => {
    for (const action of ["dev:install", "plugin:uninstall"]) {
      const result = spawnSync("pnpm", ["run", action, "--config", config], {
        cwd: workspace,
        encoding: "utf8",
        env: {
          ...process.env,
          HOME: directory,
          USERPROFILE: directory,
          OPENCODE_CONFIG_DIR: join(directory, "unused"),
        },
      });
      expect(result.status, result.stderr).toBe(0);
    }
    expect(read().plugins).toEqual([]);
    expect(existsSync(join(directory, "unused"))).toBe(false);
  });

  it.skipIf(process.platform === "win32")("sources the env example as native inline config without config writes", () => {
    const result = spawnSync("bash", [
      "-c", 'source .env.local.example; node -e "console.log(process.env.OPENCODE_CONFIG_CONTENT)"',
    ], {
      cwd: workspace,
      encoding: "utf8",
      env: {
        ...process.env,
        HOME: directory,
        OPENCODE_CONFIG_DIR: join(directory, "unused"),
      },
    });
    expect(result.status, result.stderr).toBe(0);
    expect(JSON.parse(result.stdout)).toEqual({
      $schema: "https://opencode.ai/config.json", plugins: [workspace],
    });
    expect(readdirSync(directory)).toEqual([]);
  });

  it.each([[], ["install", "--unknown"], ["inline", "--config", "nope"]])(
    "rejects invalid arguments without writing config: %j", (...args) => {
      const result = cli(args as string[]);
      expect(result.status).toBe(1);
      expect(readdirSync(directory)).toEqual([]);
    },
  );

  it.skipIf(process.platform === "win32")("keeps install/uninstall shell wrappers on the same V2 workflow", () => {
    expect(cli(["--config", config], "install").status).toBe(0);
    expect(read().plugins).toEqual([workspace]);
    expect(cli(["--config", config], "uninstall").status).toBe(0);
    expect(read().plugins).toEqual([]);
    expect(existsSync(workspace)).toBe(true);
  });

  it("prints loading-hazard warnings and a restart hint without touching other files", () => {
    const name = JSON.parse(readFileSync(join(workspace, "package.json"), "utf8")).name;
    const stale = join(directory, "plugins", "opencode-budget-maxxer");
    mkdirSync(stale, { recursive: true });
    writeFileSync(join(stale, "package.json"), JSON.stringify({ name }));
    const tui = join(directory, "tui.json");
    writeFileSync(tui, JSON.stringify({ plugin: [workspace] }));
    const result = cli(["install", "--config", config]);
    expect(result.status, result.stderr).toBe(0);
    expect(result.stdout).toContain(`Warning: Another copy of ${name} is autodiscovered at ${stale}`);
    expect(result.stdout).toContain(`Legacy ${tui} still registers this checkout`);
    expect(result.stdout).toContain("opencode service restart");
    expect(JSON.parse(readFileSync(tui, "utf8")).plugin).toEqual([workspace]);
    expect(existsSync(join(stale, "package.json"))).toBe(true);
    const again = cli(["install", "--config", config]);
    expect(again.stdout).toContain("Unchanged");
    expect(again.stdout).not.toContain("opencode service restart");
  });

  it("points every package alias at the unified script and removes old TUI installers", () => {
    const manifest = JSON.parse(readFileSync(join(workspace, "package.json"), "utf8"));
    expect(manifest.scripts["dev:install"]).toBe(manifest.scripts["plugin:install"]);
    expect(manifest.scripts["dev:uninstall"]).toBe(manifest.scripts["plugin:uninstall"]);
    for (const action of ["install", "uninstall"]) {
      expect(manifest.scripts[`plugin:${action}`]).toBe(`node scripts/plugin-config.mjs ${action}`);
      for (const prefix of ["", "dev-"]) {
        expect(existsSync(join(workspace, `scripts/${prefix}tui-${action}.mjs`))).toBe(false);
      }
      expect(existsSync(join(workspace, `scripts/${action}-server.mjs`))).toBe(false);
      expect(existsSync(join(workspace, `scripts/${action}-tui.mjs`))).toBe(false);
    }
  });
});

describe("loading-hazard diagnostics", () => {
  const env = () => ({ HOME: directory, OPENCODE_CONFIG_DIR: directory });
  const name = () => JSON.parse(readFileSync(join(workspace, "package.json"), "utf8")).name;

  function fakePackage(dir: string, manifest: Record<string, unknown>) {
    mkdirSync(dir, { recursive: true });
    writeFileSync(join(dir, "package.json"), JSON.stringify(manifest));
  }

  it("flags autodiscovered copies but not this checkout, symlinks to it, or other packages", () => {
    const stale = join(directory, "plugins", "opencode-budget-maxxer");
    fakePackage(stale, { name: name() });
    const unrelated = join(directory, "plugins", "other-plugin");
    fakePackage(unrelated, { name: "other-plugin" });
    symlinkSync(workspace, join(directory, "plugins", "linked-checkout"));
    const warnings = diagnostics(config, workspace, env()).filter(w => w.includes("autodiscovered"));
    expect(warnings).toHaveLength(1);
    expect(warnings[0]).toContain(stale);
  });

  it("flags legacy tui.json registrations of this checkout, including old dist paths", () => {
    const tui = join(directory, "tui.json");
    writeFileSync(tui, JSON.stringify({ plugin: [[join(workspace, "dist/index.js"), {}]] }));
    expect(diagnostics(config, workspace, env()).some(w => w.includes(`Legacy ${tui}`))).toBe(true);
    writeFileSync(tui, JSON.stringify({ plugin: ["unrelated-plugin"] }));
    expect(diagnostics(config, workspace, env()).some(w => w.includes("Legacy"))).toBe(false);
    writeFileSync(tui, "{ invalid");
    expect(diagnostics(config, workspace, env()).some(w => w.includes("Legacy"))).toBe(false);
  });

  it("flags a stale dist build only when the manifest no longer references it", () => {
    const root = join(directory, "checkout");
    fakePackage(root, { name: name(), exports: { ".": "./src/index.ts" } });
    mkdirSync(join(root, "dist"));
    writeFileSync(join(root, "dist/index.js"), "// stale V1 build");
    expect(diagnostics(config, root, env()).some(w => w.includes("dist/index.js"))).toBe(true);
    fakePackage(root, { name: name(), exports: { ".": "./dist/index.js" } });
    expect(diagnostics(config, root, env()).some(w => w.includes("dist/index.js"))).toBe(false);
    rmSync(join(root, "dist"), { recursive: true });
    fakePackage(root, { name: name(), exports: { ".": "./src/index.ts" } });
    expect(diagnostics(config, root, env()).some(w => w.includes("dist/index.js"))).toBe(false);
  });

  it("stays quiet for a clean isolated setup", () => {
    expect(diagnostics(config, workspace, env()).filter(w => !w.includes("dist/index.js"))).toEqual([]);
  });
});
