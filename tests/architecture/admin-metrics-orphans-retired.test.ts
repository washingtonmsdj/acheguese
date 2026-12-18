import { describe, expect, it } from "vitest";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

const ROOT = process.cwd();

// Onda 285A: ContentMetrics, EngagementMetrics e MetricsDashboard eram
// componentes orfaos do admin (707 linhas): nenhum import, barrel ou rota
// vivos os referenciavam (unica mencao era um comentario historico em
// monitoringTotalsOnda7.spec.ts). Apagados sem legado; este guard impede
// que voltem como superficie morta.
const retired = [
  "src/modules/admin/components/ContentMetrics.tsx",
  "src/modules/admin/components/EngagementMetrics.tsx",
  "src/modules/admin/components/MetricsDashboard.tsx",
];

const retiredSymbols = [
  "ContentMetrics",
  "EngagementMetrics",
  "MetricsDashboard",
  "BusinessesByNichoMetrics",
  "PostsByCategoryMetrics",
  "EventsByMonthMetrics",
  "useEngagementMetrics",
];

function sourceFiles(dir: string): string[] {
  return readdirSync(join(ROOT, dir), { withFileTypes: true }).flatMap(
    (entry) => {
      const relative = `${dir}/${entry.name}`;
      if (entry.isDirectory()) return sourceFiles(relative);
      return /\.(ts|tsx)$/.test(entry.name) ? [relative] : [];
    },
  );
}

describe("admin metrics orphan cleanup (onda 285A)", () => {
  it("keeps callerless admin metrics components retired", () => {
    for (const relativePath of retired) {
      expect(existsSync(join(ROOT, relativePath)), relativePath).toBe(false);
    }
  });

  it("does not reference retired symbols from admin or routes", () => {
    const surfaces = [
      ...sourceFiles("src/modules/admin"),
      ...sourceFiles("src/app/routes"),
    ];

    for (const relativePath of surfaces) {
      const source = readFileSync(join(ROOT, relativePath), "utf8");
      for (const symbol of retiredSymbols) {
        expect(source, `${relativePath} -> ${symbol}`).not.toContain(symbol);
      }
    }
  });
});
