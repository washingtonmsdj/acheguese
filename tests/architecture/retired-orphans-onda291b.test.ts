import { describe, expect, it } from "vitest";
import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";

const ROOT = process.cwd();
const SELF = "tests/architecture/retired-orphans-onda291b.test.ts";

// Onda 291B, legados lote 10: órfãos provados por import graph (base
// efaa193, excluindo importadores apagados nos lotes 1-9/290B): shims
// one-way modules/mobility/delivery + RideChatDialog/useDriverLocation/
// query-limits sem importador (canônico em core/*), cascata guide
// (TouristPointsMap/useTouristPoints sem página), componentes
// geospatial/maps só em barrel. Testes-string que só protegiam o morto
// ajustados: maplibre-runtime-security, g3-owner-facades,
// shared-link-boundaries. Não ressuscitar sem consumidor vivo.
const retired = [
  "src/modules/mobility/delivery/audit-timeline/types.ts",
  "src/modules/mobility/delivery/delivery/types.ts",
  "src/modules/mobility/delivery/logistics/FinancialStatusStateMachine.ts",
  "src/modules/mobility/delivery/logistics/OrderLogisticsStateMachine.ts",
  "src/modules/mobility/delivery/logistics/types.ts",
  "src/modules/mobility/delivery/order/OrderDraftService.ts",
  "src/modules/mobility/delivery/order/adapters/GastronomyOrderOriginAdapter.ts",
  "src/modules/mobility/delivery/payment-context/PaymentContextService.ts",
  "src/modules/mobility/delivery/payment-context/types.ts",
  "src/modules/mobility/delivery/proof-of-delivery/types.ts",
  "src/modules/mobility/delivery/settlement-context/SettlementContextService.ts",
  "src/modules/mobility/delivery/settlement-context/types.ts",
  "src/modules/mobility/components/RideChatDialog.tsx",
  "src/modules/mobility/hooks/useDriverLocation.ts",
  "src/modules/classifieds/jobs/constants/query-limits.ts",
  "src/core/guide/tourist-points/components/TouristPointsMap.tsx",
  "src/core/guide/tourist-points/hooks/useTouristPoints.ts",
  "src/core/geospatial/components/DistanceBadge.tsx",
  "src/core/geospatial/components/NearbyToggle.tsx",
  "src/core/maps/components/v3/MapLayerToggle.tsx",
  "src/core/maps/components/ViewOnMapButton.tsx",
  "src/modules/mobility/delivery/order/adapters/BusinessServiceOrderOriginAdapter.ts",
  "src/core/geospatial/components/distanceBadgeFormat.ts",
  "src/core/geospatial/components/distanceBadgeFormat.spec.ts",
];

function walk(dir: string): string[] {
  if (!existsSync(join(ROOT, dir))) return [];
  return readdirSync(join(ROOT, dir)).flatMap((entry) => {
    const full = `${dir}/${entry}`;
    if (statSync(join(ROOT, full)).isDirectory()) return walk(full);
    return /\.(ts|tsx)$/.test(entry) ? [full] : [];
  });
}

describe("retired orphans onda 291B legados lote 10", () => {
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

  it("keeps canonical core owners of the retired shims present", () => {
    for (const canonical of [
      "src/core/mobility/delivery/order/OrderDraftService.ts",
      "src/core/mobility/components/RideChatDialog.tsx",
      "src/core/mobility/hooks/useDriverLocation.ts",
      "src/core/classifieds/jobs/constants/query-limits.ts",
    ]) {
      expect(existsSync(join(ROOT, canonical)), canonical).toBe(true);
    }
  });
});
