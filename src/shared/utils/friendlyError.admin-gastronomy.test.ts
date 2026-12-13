import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

/**
 * Trava da onda erros-2: admin e gastronomia não exibem erro cru.
 * Log interno e diagnóstico operacional são as únicas exceções (propósito
 * é justamente o detalhe técnico, nunca toast/tela do usuário).
 */
const ROOTS = [
  "src/core/admin",
  "src/modules/admin",
  "src/core/verticals/gastronomy",
  "src/modules/business/gastronomy",
];
const ALLOWLIST = new Set([
  "src/core/admin/services/AdminCommunityInterestService.ts", // logger.error
  "src/core/admin/services/AdminProfileGovernanceAuthLoaders.ts", // logger.error
  "src/core/admin/services/OperationalDiagnosticsService.ts", // diagnóstico
]);
const RAW =
  /toast\.error\([^)]*\.message|instanceof Error\s*\?\s*\w+\.message|description:\s*\w*[Ee]rror\w*\.message|\{\w*error\w*\.message\}/;

function walk(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return walk(path);
    return /\.(ts|tsx)$/.test(name) && !/\.(test|spec)\./.test(name)
      ? [path]
      : [];
  });
}

describe("admin/gastronomia sem erro cru na tela", () => {
  it("nenhum toast/descrição/JSX usa .message direto", () => {
    const offenders = ROOTS.flatMap(walk)
      .filter((path) => !ALLOWLIST.has(path))
      .filter((path) => RAW.test(readFileSync(path, "utf8")));
    expect(offenders).toEqual([]);
  });
});
