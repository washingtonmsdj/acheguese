import { describe, expect, it } from "vitest";
import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";

const ROOT = process.cwd();
const SELF = "tests/architecture/retired-orphans-onda295b.test.ts";

// Onda 295B, legados lote 14: base efaa193 + lotes 1-13 em ordem.
// Shims de 1-2 linhas (re-export puro) fora das facades protegidas por
// g3-owner-facades apagados; todos os importadores (incl. vi.mock em
// BuscaPage.spec e barrels admin/business/profile/gastronomy)
// religados direto ao canônico, provado por import graph + grep de
// mocks/path-refs. AdminConfiguracoes era alias de AdminOperacoes
// (rota /admin/configuracoes preservada no lazy import) e
// AdminVerificacoes alias de AdminVerificationsPage (lazy já era
// canônico). EmailLogsPage/WorkOpportunities e superfícies pausadas
// com dono intactos. Não ressuscitar sem consumidor.
const retired = [
  "src/core/admin/services/AdminVagasRuntimeService.ts",
  "src/modules/admin/hooks/useAdminGuard.ts",
  "src/modules/admin/pages/AdminConfiguracoes.tsx",
  "src/modules/admin/pages/AdminVerificacoes.tsx",
  "src/modules/business/config/categoryFilters.ts",
  "src/modules/business/gastronomy/constants/cuisine.ts",
  "src/modules/business/hooks/useBusinessById.ts",
  "src/modules/business/hooks/useBusinessList.ts",
  "src/modules/business/hooks/useBusinessNavigation.ts",
  "src/modules/business/hooks/useBusinessUrls.ts",
  "src/modules/community-events/constants.ts",
  "src/modules/profile/hooks/usePerfilPageV3.ts",
];

function walk(dir: string): string[] {
  if (!existsSync(join(ROOT, dir))) return [];
  return readdirSync(join(ROOT, dir)).flatMap((entry) => {
    const full = `${dir}/${entry}`;
    if (statSync(join(ROOT, full)).isDirectory()) return walk(full);
    return /\.(ts|tsx)$/.test(entry) ? [full] : [];
  });
}

describe("retired orphans onda 295B legados lote 14", () => {
  it("keeps every retired shim physically absent", () => {
    for (const file of retired) {
      expect(existsSync(join(ROOT, file)), file).toBe(false);
    }
  });

  it("keeps no import or path-string reference to retired files", () => {
    const sources = [...walk("src"), ...walk("tests")].filter(
      (file) =>
        file !== SELF &&
        !/^tests\/architecture\/.*(?:retired|orphan).*\.test\.ts$/.test(file),
    );
    for (const file of sources) {
      const content = readFileSync(join(ROOT, file), "utf8");
      for (const target of retired) {
        expect(content.includes(target), `${file} -> ${target}`).toBe(false);
      }
    }
  });

  it("keeps canonical owners present", () => {
    for (const canonical of [
      "src/core/admin/services/AdminVagasService.ts",
      "src/core/admin/hooks/useAdminGuard.ts",
      "src/modules/admin/pages/AdminOperacoes.tsx",
      "src/core/verification/pages/AdminVerificationsPage.tsx",
      "src/core/business/config/categoryFilters.ts",
      "src/core/verticals/gastronomy/index.ts",
      "src/core/business/hooks/useBusinessById.ts",
      "src/core/business/hooks/useBusinessList.ts",
      "src/core/business/hooks/useBusinessNavigation.ts",
      "src/core/business/hooks/useBusinessUrls.ts",
      "src/shared/taxonomy/events.ts",
      "src/core/profiles/hooks/useContaWorkspace.ts",
    ]) {
      expect(existsSync(join(ROOT, canonical)), canonical).toBe(true);
    }
  });
});
