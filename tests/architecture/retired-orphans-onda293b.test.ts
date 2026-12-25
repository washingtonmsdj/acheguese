import { describe, expect, it } from "vitest";
import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";

const ROOT = process.cwd();
const SELF = "tests/architecture/retired-orphans-onda293b.test.ts";

// Onda 293B, legados lote 12: órfãos provados por import graph (base
// efaa193 + lotes 1-11 aplicados em ordem): zero importador (vivo, teste
// ou barrel) e zero referência de path em src/tests/tools. Admin metrics
// sem consumidor (Content/Engagement/MetricsDashboard); duplicatas do
// canônico vivo: modules MobilitySettingsPanel (core/admin), detail
// SellerCard (ClassificadoDetailPageSections), profiles/types/Author
// (profiles/views/Author); shims/re-exports mortos: profiles/types.ts,
// classifieds/jobs/types.ts, modules/community-issues/index.ts e tipos
// network sem consumidor. EmailLogsPage/WorkOpportunities, previews dev
// (entrypoints html), barrels de API pública e superfícies pausadas com
// dono/teste de ownership intactos. Não ressuscitar sem consumidor.
const retired = [
  "src/modules/admin/components/ContentMetrics.tsx",
  "src/modules/admin/components/EngagementMetrics.tsx",
  "src/modules/admin/components/MetricsDashboard.tsx",
  "src/modules/admin/components/MobilitySettingsPanel.tsx",
  "src/modules/classifieds/components/detail/SellerCard.tsx",
  "src/core/business/types/network.ts",
  "src/core/profiles/types.ts",
  "src/core/profiles/types/Author.ts",
  "src/modules/classifieds/jobs/types.ts",
  "src/modules/community-issues/index.ts",
];

function walk(dir: string): string[] {
  if (!existsSync(join(ROOT, dir))) return [];
  return readdirSync(join(ROOT, dir)).flatMap((entry) => {
    const full = `${dir}/${entry}`;
    if (statSync(join(ROOT, full)).isDirectory()) return walk(full);
    return /\.(ts|tsx)$/.test(entry) ? [full] : [];
  });
}

describe("retired orphans onda 293B legados lote 12", () => {
  it("keeps every retired orphan physically absent", () => {
    for (const file of retired) {
      expect(existsSync(join(ROOT, file)), file).toBe(false);
    }
  });

  it("keeps no import or path-string reference to retired orphans", () => {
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

  it("keeps canonical owners of the retired duplicates present", () => {
    for (const canonical of [
      "src/core/admin/components/MobilitySettingsPanel.tsx",
      "src/modules/classifieds/pages/ClassificadoDetailPageSections.tsx",
      "src/core/profiles/views/Author.ts",
      "src/core/profiles/services/types.ts",
      "src/modules/classifieds/jobs/types/vagas.types.ts",
      "src/core/community-issues/index.ts",
    ]) {
      expect(existsSync(join(ROOT, canonical)), canonical).toBe(true);
    }
  });
});
