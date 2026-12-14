import { existsSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

/**
 * Coerência dos scripts agregadores de teste: o nome promete, o comando cumpre.
 *
 * - `test:e2e` roda a suíte Playwright inteira (testDir do config), não um
 *   spec isolado; exclusões são só os testIgnore de segurança do config
 *   (lifecycle autenticado sem env, mutantes sem alvo seguro).
 * - `test:all` é Vitest geral + E2E, não uma seleção parcial.
 * - A seleção rápida antiga vive com nome honesto em `test:smoke`, e o spec
 *   isolado em `test:e2e:tourist-points`.
 * - Nenhum workflow de PR chama os agregadores completos: o CI usa seleções
 *   curadas, então ampliar o agregador não explode o custo do CI.
 */
const pkg = JSON.parse(readFileSync("package.json", "utf8")) as {
  scripts: Record<string, string>;
};
const scripts = pkg.scripts;

describe("test scripts coherence", () => {
  it("test:e2e runs the whole Playwright suite, not a single spec", () => {
    expect(scripts["test:e2e"]).toContain("playwright test");
    expect(scripts["test:e2e"]).not.toContain(".spec.ts");
    expect(scripts["test:e2e:tourist-points"]).toContain(
      "tests/e2e/tourist-points.spec.ts",
    );
    expect(existsSync("tests/e2e/tourist-points.spec.ts")).toBe(true);
  });

  it("test:all is the full Vitest suite plus E2E", () => {
    expect(scripts["test"]).toBe("vitest --run");
    expect(scripts["test:all"]).toBe("npm run test && npm run test:e2e");
  });

  it("test:smoke keeps the quick deterministic selection under an honest name", () => {
    expect(scripts["test:smoke"]).toBe(
      "npm run test:ssot && npm run test:regression && npm run test:e2e:mvp",
    );
    for (const spec of [
      "tests/e2e/territory-home-operational.spec.ts",
      "tests/e2e/launch-scope-public.spec.ts",
    ]) {
      expect(scripts["test:e2e:mvp"]).toContain(spec);
      expect(existsSync(spec), spec).toBe(true);
    }
  });

  it("documents the aggregator semantics in tests/README.md", () => {
    const readme = readFileSync("tests/README.md", "utf8");
    for (const name of ["test:all", "test:e2e", "test:smoke"]) {
      expect(readme).toContain(`npm run ${name}`);
    }
  });
});
