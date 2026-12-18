import { describe, expect, it } from "vitest";
import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import { join, relative } from "node:path";

const ROOT = process.cwd();
const SELF = "tests/architecture/retired-orphans-onda287b.test.ts";

// Onda 287B, legados lote 8: órfãos provados por import graph a partir
// de src/main.tsx + busca de stem/símbolo em src/tests/tools/scripts/
// public. Zero importador vivo e zero rota/registry; os únicos
// apontadores eram barrels mortos (export removido junto), testes-string
// que só liam o arquivo morto (asserções removidas, superfícies vivas
// mantidas) ou cascatas de lotes anteriores (alertTypes só servia
// AlertCard/AlertForm do lote 4; useConnectionState só servia
// ConnectionStatusBanner da onda 280; useSafetyIncident só servia
// useSafetyIncidents; useRideReports só servia CreateReportModal;
// HowItWorksSteps só servia MobilidadeTabs). Não ressuscitar:
// superfície nova nasce no módulo dono atual, sem legado.
const retired = [
  "src/core/alerts/constants/alertTypes.ts",
  "src/core/alerts/hooks/useConfirmAlert.ts",
  "src/core/governance/services/TerritoryGovernanceService.ts",
  "src/core/location/hooks/useLocationsByState.spec.ts",
  "src/core/location/hooks/useLocationsByState.ts",
  "src/core/maps/components/v3/MapMarkerPopup.tsx",
  "src/core/maps/components/v3/controls/MapNeighborhoodsControl.tsx",
  "src/core/maps/hooks/useUserLocation.ts",
  "src/core/maps/services/IpGeolocationService.ts",
  "src/core/maps/services/NeighborhoodBoundaryService.ts",
  "src/core/safety/hooks/useSafetyIncident.ts",
  "src/core/safety/hooks/useSafetyIncidents.ts",
  "src/core/tracking/hooks/useConnectionState.ts",
  "src/modules/ai/core/hooks/useAiImage.ts",
  "src/modules/ai/integrations/community/index.ts",
  "src/modules/ai/integrations/community/useCommunityComposerAssist.ts",
  "src/modules/classifieds/hooks/useClassifiedsRollout.ts",
  "src/modules/classifieds/hooks/useNeighborhoodsWithClassifieds.ts",
  "src/modules/guide/hooks/useHasTouristPoints.ts",
  "src/modules/mobility/components/CreateReportModal.tsx",
  "src/modules/mobility/components/DriverRegistrationModal.tsx",
  "src/modules/mobility/components/MobilidadeFeed.tsx",
  "src/modules/mobility/components/PassengerRideChatButton.tsx",
  "src/modules/mobility/components/RouteEstimateSummaryCard.tsx",
  "src/modules/mobility/components/driver/DriverHeader.tsx",
  "src/modules/mobility/components/driver/DriverPresenceStats.tsx",
  "src/modules/mobility/components/driver/DriverRegistrationCTA.tsx",
  "src/modules/mobility/components/driver/DriverStatsCompact.tsx",
  "src/modules/mobility/components/landing/HowItWorksSteps.tsx",
  "src/modules/mobility/components/landing/MobilidadeTabs.tsx",
  "src/modules/mobility/hooks/useDriverOffers.ts",
  "src/modules/mobility/hooks/useRideReports.ts",
  "src/modules/professionals/services/components/ProfessionalActionButtons.tsx",
  "src/modules/professionals/services/hooks/useServicesCoverage.ts",
  "src/modules/professionals/services/hooks/useServicesRollout.ts",
  "src/shared/components/hero/HeroBannerCarousel.tsx",
  "src/shared/components/powerbi/PowerBIEmbed.tsx",
  "src/shared/components/powerbi/index.ts",
];

function walk(dir: string): string[] {
  if (!existsSync(dir)) return [];
  return readdirSync(dir).flatMap((entry) => {
    const full = join(dir, entry);
    if (statSync(full).isDirectory()) return walk(full);
    return /\.(ts|tsx|css)$/.test(entry) ? [full] : [];
  });
}

describe("retired orphans onda 287B lote 8", () => {
  it("keeps every retired orphan physically absent", () => {
    for (const file of retired) {
      expect(existsSync(join(ROOT, file)), file).toBe(false);
    }
  });

  it("keeps no live source, test or tool pointing at a retired path", () => {
    const offenders: string[] = [];
    for (const dir of ["src", "tests", "tools"]) {
      for (const full of walk(join(ROOT, dir))) {
        const rel = relative(ROOT, full).split("\\").join("/");
        if (rel === SELF) continue;
        const source = readFileSync(full, "utf8");
        for (const file of retired) {
          if (source.includes(file)) offenders.push(`${rel} -> ${file}`);
        }
      }
    }
    expect(offenders).toEqual([]);
  });
});
