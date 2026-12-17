import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

const root = process.cwd();
const read = (path: string) => readFileSync(resolve(root, path), "utf8");

describe("coverage gate", () => {
  it("test:coverage executa o runner versionado", () => {
    const pkg = JSON.parse(read("package.json"));
    expect(pkg.scripts["test:coverage"]).toBe(
      "node tools/release/run-coverage.mjs",
    );
    expect(pkg.devDependencies["@vitest/coverage-v8"]).toBeTruthy();
  });

  it("runner trava seleção unitária pura e pisos medidos", () => {
    const runner = read("tools/release/run-coverage.mjs");
    // Roots têm fonte única (SSOT onda 14): o guard lê a autoridade, não a cópia.
    expect(runner).toContain("test-selection-registry.mjs");
    const roots = read("tools/ci/test-selection-registry.mjs");
    for (const scope of [
      "src/app/config",
      "src/core/auth",
      "src/core/session",
      "src/core/business",
      "src/core/maps",
      "src/core/privacy",
    ]) {
      expect(roots).toContain(`"${scope}"`);
    }
    expect(runner).toContain("statements: 23");
    expect(runner).toContain("branches: 20");
    expect(runner).toContain("functions: 27");
    expect(runner).toContain("lines: 24");
    expect(runner).toContain("--coverage.thresholds.");
  });

  it("vitest.config não declara threshold fictício sem script", () => {
    const config = read("vitest.config.ts");
    expect(config).not.toMatch(/branches:\s*80/);
    expect(config).toContain("run-coverage.mjs");
  });
});
