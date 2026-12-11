import { existsSync, readFileSync } from "node:fs";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import ts from "typescript";
import { describe, expect, it } from "vitest";

const root = fileURLToPath(new URL("../", import.meta.url));
const manifest = JSON.parse(readFileSync(resolve(root, "package.json"), "utf8"));

describe("published V2 source package", () => {
  it("exports real source modules instead of missing build artifacts", () => {
    expect(Object.keys(manifest.exports)).toEqual([".", "./server", "./tui", "./rpc"]);
    for (const entry of Object.values(manifest.exports) as Array<{
      types: string;
      import: string;
    }>) {
      expect(entry.types).toBe(entry.import);
      expect(existsSync(resolve(root, entry.import))).toBe(true);
      expect(entry.import).not.toContain("dist/");
    }
  });

  it("publishes the complete entrypoint graph without aliases or legacy imports", () => {
    const queue = Object.values(manifest.exports).map(
      (entry) => (entry as { import: string }).import,
    );
    const visited = new Set<string>();

    while (queue.length) {
      const relative = queue.pop()!;
      const filename = resolve(root, relative);
      if (visited.has(filename)) continue;
      visited.add(filename);

      expect(existsSync(filename), relative).toBe(true);
      expect(manifest.files, relative).toContain(
        relative.replace(/^\.\//, ""),
      );
      const source = ts.createSourceFile(
        filename,
        readFileSync(filename, "utf8"),
        ts.ScriptTarget.Latest,
        true,
      );
      for (const statement of source.statements) {
        if (
          (!ts.isImportDeclaration(statement) && !ts.isExportDeclaration(statement)) ||
          !statement.moduleSpecifier ||
          !ts.isStringLiteral(statement.moduleSpecifier)
        ) continue;

        const specifier = statement.moduleSpecifier.text;
        expect(specifier).not.toMatch(/^@\/|^@opencode-ai\//);
        if (specifier.startsWith(".")) {
          expect(specifier).toMatch(/\.tsx?$/);
          const dependency = resolve(dirname(filename), specifier);
          queue.push(dependency.slice(root.length));
        }
      }
    }

    // All reachable modules should be in the files list; count may grow as the plugin expands.
    expect(visited.size).toBeGreaterThanOrEqual(4);
  });

  it("keeps server-only provider modules out of the TUI import graph", () => {
    const tuiEntry = (manifest.exports["./tui"] as { import: string }).import;
    const queue = [tuiEntry.replace(/^\.\//, "")];
    const visited = new Set<string>();

    while (queue.length) {
      const relative = queue.pop()!;
      if (visited.has(relative)) continue;
      visited.add(relative);

      expect(relative).not.toMatch(/^src\/server\//);
      expect(relative).not.toMatch(
        /^src\/providers\/[^/]+\/(?:credentials|server-adapter)\.ts$/,
      );

      const filename = resolve(root, relative);
      const source = ts.createSourceFile(
        filename,
        readFileSync(filename, "utf8"),
        ts.ScriptTarget.Latest,
        true,
      );
      for (const statement of source.statements) {
        if (
          (!ts.isImportDeclaration(statement) && !ts.isExportDeclaration(statement)) ||
          !statement.moduleSpecifier ||
          !ts.isStringLiteral(statement.moduleSpecifier)
        ) continue;

        const specifier = statement.moduleSpecifier.text;
        if (specifier.startsWith(".")) {
          const dependency = resolve(dirname(filename), specifier);
          queue.push(dependency.slice(root.length));
        }
      }
    }
  });

  it("pins the V2 SDK and keeps host UI runtimes as peers", () => {
    expect(manifest.dependencies).toEqual({ "@opencode/plugin": "2.4.4" });
    expect(manifest.peerDependencies).not.toHaveProperty("@opencode-ai/plugin");
    expect(manifest.devDependencies).not.toHaveProperty("@opencode-ai/plugin");
    expect(manifest.devDependencies).not.toHaveProperty("@opencode-ai/sdk");
    for (const name of ["@opentui/core", "@opentui/solid", "solid-js"]) {
      expect(manifest.peerDependencies).toHaveProperty(name);
      expect(manifest.devDependencies).toHaveProperty(name);
      expect(manifest.dependencies).not.toHaveProperty(name);
    }
    expect(manifest.dependencies).not.toHaveProperty("@opentui/keymap");
    expect(manifest.devDependencies).not.toHaveProperty("tsc-alias");
    expect(manifest.scripts.build).not.toContain("build-tui");
  });
});
