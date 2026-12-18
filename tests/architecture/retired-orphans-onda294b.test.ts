import { describe, expect, it } from "vitest";
import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";

const ROOT = process.cwd();
const SELF = "tests/architecture/retired-orphans-onda294b.test.ts";

// Onda 294B, legados lote 13: base efaa193 + lotes 1-12 em ordem.
// Duplicata byte-idêntica (md5 igual) communityDesignSystem em
// core/community/components/styles apagada; importadores religados ao
// canônico core/community-feed/styles. Shims de 1-2 linhas
// modules/* -> core/* (mobilidade, guide, profile, central,
// comunicação) e app/components/SEO + shared/lib/utils apagados;
// todos os importadores religados direto ao canônico (provado por
// import graph, zero path-ref restante). Facades protegidas por
// g3-owner-facades, EmailLogsPage/WorkOpportunities e superfícies
// pausadas com dono intactos. Não ressuscitar sem consumidor.
const retired = [
  "src/core/community/components/styles/communityDesignSystem.ts",
  "src/modules/mobility/components/RideTrackingMap.tsx",
  "src/modules/mobility/components/driver/DriverEarningsCard.tsx",
  "src/modules/mobility/components/driver/DriverNotifications.tsx",
  "src/modules/mobility/components/driver/DriverRidesList.tsx",
  "src/modules/mobility/components/driver/DriverRidesTab.tsx",
  "src/modules/mobility/components/driver/DriverSettingsPanel.tsx",
  "src/modules/mobility/components/driver/MotoboyDeliveryActions.tsx",
  "src/modules/mobility/components/driver/WeeklyEarningsChart.tsx",
  "src/modules/mobility/hooks/useDriverDashboardBase.ts",
  "src/modules/mobility/hooks/useMotoristaPage.ts",
  "src/modules/mobility/hooks/useRideChat.ts",
  "src/modules/mobility/hooks/useMobilityUrls.ts",
  "src/modules/mobility/utils/failedDelivery.ts",
  "src/modules/mobility/types/types.ts",
  "src/modules/mobility/delivery/incidents/types.ts",
  "src/modules/mobility/delivery/order/types.ts",
  "src/modules/mobility/delivery/order/sourceMetadata.ts",
  "src/modules/mobility/delivery/services/OrderDeliverySSOTService.ts",
  "src/modules/guide/services/TouristPointQueryService.ts",
  "src/modules/guide/services/TouristPointService.ts",
  "src/modules/profile/components/cards/DriverOperationalSnapshotCard.tsx",
  "src/modules/profile/components/cards/DriverVehicleDetailsCard.tsx",
  "src/modules/profile/hooks/useProfileHub.ts",
  "src/modules/central/routes/centralRoutes.ts",
  "src/app/components/SEO.tsx",
  "src/shared/lib/utils.ts",
  "src/modules/communication-territorial/types/errors.ts",
];

function walk(dir: string): string[] {
  if (!existsSync(join(ROOT, dir))) return [];
  return readdirSync(join(ROOT, dir)).flatMap((entry) => {
    const full = `${dir}/${entry}`;
    if (statSync(join(ROOT, full)).isDirectory()) return walk(full);
    return /\.(ts|tsx)$/.test(entry) ? [full] : [];
  });
}

describe("retired orphans onda 294B legados lote 13", () => {
  it("keeps every retired shim/duplicate physically absent", () => {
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
      "src/core/community-feed/styles/communityDesignSystem.ts",
      "src/core/mobility/components/RideTrackingMap.tsx",
      "src/core/mobility/hooks/useRideChat.ts",
      "src/core/guide/tourist-points/services/TouristPointService.ts",
      "src/core/profiles/hooks/useProfileHub.ts",
      "src/core/routing/config/centralRoutes.ts",
      "src/shared/components/seo/SEO.tsx",
      "src/shared/utils/cn.ts",
    ]) {
      expect(existsSync(join(ROOT, canonical)), canonical).toBe(true);
    }
  });
});
