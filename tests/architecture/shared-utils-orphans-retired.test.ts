import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { describe, expect, it } from "vitest";

/**
 * Onda 281 (legados/órfãos): lote fechado de utilitários mortos em
 * src/shared/utils, provado por grafo de imports com inbound zero fora
 * do próprio teste (featureFlags, dateUtils e feedCache só eram
 * importados pelos specs que os acompanhavam; accessibility,
 * commentTree, contentFilter e urlUtils não tinham importador algum).
 * Vários duplicavam owners canônicos vivos (reservedSlugs, textUtils,
 * AccessibilityProvider, core/comments) — SSOT sem legado: não voltam.
 */
const root = process.cwd();
const pathOf = (path: string) => resolve(root, path);

const retiredPaths = [
  "src/shared/utils/featureFlags.ts",
  "src/shared/utils/__tests__/featureFlags.education.test.ts",
  "src/shared/utils/accessibility.ts",
  "src/shared/utils/commentTree.ts",
  "src/shared/utils/contentFilter.ts",
  "src/shared/utils/dateUtils.ts",
  "src/shared/utils/dateUtils.test.ts",
  "src/shared/utils/feedCache.ts",
  "src/shared/utils/__tests__/feedCache.spec.ts",
  "src/shared/utils/urlUtils.ts",
] as const;

const retiredModules = [
  "featureFlags",
  "accessibility",
  "commentTree",
  "contentFilter",
  "dateUtils",
  "feedCache",
  "urlUtils",
] as const;

// Import (estático, dinâmico ou re-export) apontando para o módulo
// aposentado, por alias ou relativo: "@/shared/utils/featureFlags",
// "../featureFlags", "./dateUtils". Basename solto em outro domínio
// (ex.: components/accessibility) não casa: exige utils/<nome> ou
// especificador relativo terminando no nome.
const retiredImportRe = new RegExp(
  `["'](?:[^"']*utils/(?:${retiredModules.join("|")})|\\.{1,2}/(?:${retiredModules.join("|")}))["']`,
);

function walk(dir: string): string[] {
  const out: string[] = [];
  for (const entry of readdirSync(pathOf(dir), { withFileTypes: true })) {
    if (entry.name === "node_modules") continue;
    const rel = `${dir}/${entry.name}`;
    if (entry.isDirectory()) out.push(...walk(rel));
    else if (/\.(?:ts|tsx|js|jsx|mjs|cjs)$/.test(entry.name)) out.push(rel);
  }
  return out;
}

describe("shared/utils orphan legacy retirement (onda 281)", () => {
  it("keeps the callerless utils and their exclusive specs retired", () => {
    for (const path of retiredPaths) {
      expect(existsSync(pathOf(path)), path).toBe(false);
    }
  });

  it("has no import of a retired module anywhere in src/api/tools/tests", () => {
    const self = "tests/architecture/shared-utils-orphans-retired.test.ts";
    const offenders: string[] = [];
    for (const dir of ["src", "api", "tools", "tests"]) {
      for (const file of walk(dir)) {
        if (file === self) continue;
        if (retiredImportRe.test(readFileSync(pathOf(file), "utf8"))) {
          offenders.push(file);
        }
      }
    }
    expect(offenders).toEqual([]);
  });

  it("keeps config and allowlist free of the retired paths", () => {
    const eslint = readFileSync(pathOf("eslint.config.js"), "utf8");
    expect(eslint).not.toContain("src/shared/utils/commentTree.ts");

    const allowlist = readFileSync(
      pathOf("tests/architecture/guard-selection-src-allowlist.json"),
      "utf8",
    );
    for (const path of retiredPaths) {
      expect(allowlist, path).not.toContain(path);
    }
  });

  it("keeps the canonical owners the retired utils duplicated", () => {
    expect(existsSync(pathOf("src/core/routing/reservedSlugs.ts"))).toBe(true);
    expect(
      readFileSync(pathOf("src/shared/utils/textUtils.ts"), "utf8"),
    ).toContain("export function formatRelativeTime");
    expect(
      existsSync(
        pathOf("src/shared/components/accessibility/AccessibilityProvider.tsx"),
      ),
    ).toBe(true);
    expect(existsSync(pathOf("src/core/comments/services/comments.queries.ts"))).toBe(
      true,
    );
  });
});
