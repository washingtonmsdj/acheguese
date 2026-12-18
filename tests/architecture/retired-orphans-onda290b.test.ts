import { describe, expect, it } from "vitest";
import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import { join, relative } from "node:path";

const ROOT = process.cwd();
const SELF = "tests/architecture/retired-orphans-onda290b.test.ts";

// Onda 290B, legados (continuação do lote 9 da 289B): órfãos provados
// por import graph a partir de src/main.tsx + testes/tools como raízes,
// excluindo importadores já removidos nos lotes 1-9. Zero importador
// vivo, zero rota/registry e zero referência-string fora de docs de
// arquivo: cascata guide dos lotes 8/9 (hooks/saved-service sem página),
// shims one-way modules/mobility -> core/mobility sem consumidor,
// EventAnalyticsCard cujo único importador saiu no lote 3 (asserções do
// teste-string removidas junto) e CategorySelector de classificados sem
// importador. Não ressuscitar: superfície nova nasce no módulo dono
// atual (core/mobility, core/guide), sem legado.
const retired = [
  "src/modules/guide/hooks/useTouristPoint.ts",
  "src/modules/guide/hooks/useTouristPoints.ts",
  "src/modules/guide/services/TouristPointSavedService.ts",
  "src/modules/guide/services/index.ts",
  "src/modules/mobility/components/driver/DriverAvailabilityLayout.tsx",
  "src/modules/mobility/components/driver/DriverDeliveriesLayout.tsx",
  "src/modules/mobility/components/driver/DriverEarningsLayout.tsx",
  "src/modules/mobility/components/driver/DriverProfileLayout.tsx",
  "src/modules/mobility/components/driver/DriverRidesLayout.tsx",
  "src/modules/mobility/components/driver/DriverTrustFeedbackPanel.tsx",
  "src/modules/mobility/delivery/order/money.ts",
  "src/modules/mobility/delivery/services/OrderDeliveryLinkService.ts",
  "src/modules/mobility/hooks/index.ts",
  "src/modules/mobility/hooks/useDriverOperationalStatus.ts",
  "src/modules/mobility/routes/mobilityNavigation.ts",
  "src/modules/mobility/routes/mobilityRoutes.ts",
  "src/modules/mobility/types.ts",
  "src/modules/mobility/types/index.ts",
  "src/modules/mobility/types/ride.ts",
  "src/modules/community-events/components/EventAnalyticsCard.tsx",
  "src/modules/classifieds/components/CategorySelector.tsx",
];

function walk(dir: string): string[] {
  if (!existsSync(dir)) return [];
  return readdirSync(dir).flatMap((entry) => {
    const full = join(dir, entry);
    if (statSync(full).isDirectory()) return walk(full);
    return /\.(ts|tsx)$/.test(entry) ? [full] : [];
  });
}

describe("retired orphans onda 290B legados", () => {
  it("keeps every retired orphan physically absent", () => {
    for (const file of retired) {
      expect(existsSync(join(ROOT, file)), file).toBe(false);
    }
  });

  it("keeps live code free of imports of retired orphans", () => {
    const stems = retired.map((file) => file.replace(/\.(ts|tsx)$/, ""));
    const offenders: string[] = [];
    for (const dir of ["src", "tests", "tools"]) {
      for (const full of walk(join(ROOT, dir))) {
        const rel = relative(ROOT, full);
        if (rel === SELF) continue;
        const source = readFileSync(full, "utf8");
        for (const stem of stems) {
          const alias = stem.replace(/^src\//, "@/");
          if (
            source.includes(`from "${alias}"`) ||
            source.includes(`from '${alias}'`) ||
            source.includes(`import("${alias}")`) ||
            source.includes(`import('${alias}')`)
          ) {
            offenders.push(`${rel} -> ${stem}`);
          }
        }
      }
    }
    expect(offenders).toEqual([]);
  });
});
