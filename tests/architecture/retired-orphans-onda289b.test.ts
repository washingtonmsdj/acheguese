import { describe, expect, it } from "vitest";
import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import { join, relative } from "node:path";

const ROOT = process.cwd();
const SELF = "tests/architecture/retired-orphans-onda289b.test.ts";

// Onda 289B, legados lote 9: órfãos provados por import graph a partir
// de src/main.tsx + testes/tools como raízes, excluindo importadores já
// removidos nos lotes 1-8 e no vagas-legado (288B). Zero importador vivo
// e zero rota/registry; os únicos apontadores eram cascatas dos lotes
// anteriores (guide via TouristPointList/RouteResolver dos lotes 1/4,
// ServiceCard/useProfessionalDetail via lote 5/8, central via lote 3),
// shims one-way sem consumidor ou testes-string que só liam o arquivo
// morto (asserções removidas, superfícies vivas mantidas). Não
// ressuscitar: superfície nova nasce no módulo dono atual, sem legado.
const retired = [
  "src/app/components/PublicRootOverlays.tsx",
  "src/app/components/auth/InterestedCTAs.tsx",
  "src/core/admin/config/subscription-status.ts",
  "src/core/auth/hooks/usePasswordChange.ts",
  "src/core/community-groups/hooks/useFavoriteGroups.ts",
  "src/core/community-issues/utils/communityTerritoryPresentation.ts",
  "src/core/guide/tourist-points/hooks/useCommunityPhotos.ts",
  "src/core/moderation/components/ReportReasonDialog.tsx",
  "src/core/profiles/types/PublicProfile.ts",
  "src/modules/business/hooks/useBusinessDistance.ts",
  "src/modules/business/hooks/useUserPosition.ts",
  "src/modules/business/types/network.ts",
  "src/modules/central/components/CentralBreadcrumbs.tsx",
  "src/modules/central/components/CentralMobilityHubPage.tsx",
  "src/modules/central/guards/DriverGuard.tsx",
  "src/modules/central/guards/ProfessionalGuard.tsx",
  "src/modules/central/pages/CentralMotoboyPage.tsx",
  "src/modules/central/pages/CentralMotoristaPage.tsx",
  "src/modules/central/pages/CentralProfissionalPage.model.ts",
  "src/modules/central/pages/CentralProfissionalPage.tsx",
  "src/modules/central/pages/CentralProfissionalPageSections.tsx",
  "src/modules/communication-territorial/types/communicationDashboard.ts",
  "src/modules/community-issues/pages/ProblemasPage.tsx",
  "src/modules/guide/components/CommunityPhotosGallery.tsx",
  "src/modules/guide/components/RelatedPointsBlock.tsx",
  "src/modules/guide/components/TouristPointCard.tsx",
  "src/modules/guide/components/TouristPointCategoryCards.tsx",
  "src/modules/guide/components/TouristPointDiscoveryCard.tsx",
  "src/modules/guide/components/TouristPointEmptyState.tsx",
  "src/modules/guide/components/TouristPointFactsPanel.tsx",
  "src/modules/guide/components/TouristPointGallery.tsx",
  "src/modules/guide/components/TouristPointMapSection.tsx",
  "src/modules/guide/components/TouristPointSectionCarousel.tsx",
  "src/modules/guide/components/TouristPointTipsSection.tsx",
  "src/modules/guide/hooks/useSavedTouristPoint.ts",
  "src/modules/guide/pages/TouristPointDetailPage.tsx",
  "src/modules/guide/pages/TouristPointsPage.tsx",
  "src/modules/professionals/services/components/ServiceCard.tsx",
  "src/modules/professionals/services/components/TopRatedSection.tsx",
  "src/modules/professionals/services/hooks/useProfessionalDetail.ts",
  "src/modules/profile/components/ActivityTimeline.tsx",
  "src/modules/profile/components/EmptyStateProfile.tsx",
  "src/modules/profile/components/ProfileActiveRideCard.tsx",
  "src/modules/profile/components/ProfilePostCard.tsx",
  "src/modules/profile/schemas/profile.schema.ts",
];

// Importadores já removidos nos lotes 5 e 8: no base eles ainda existem
// e importam useProfessionalDetail; após os lotes, somem fisicamente.
const retiredInPreviousLots = new Set([
  "src/modules/professionals/services/components/ProfessionalDetails.tsx",
  "src/modules/professionals/services/components/ProfessionalHeader.tsx",
]);

function walk(dir: string): string[] {
  if (!existsSync(dir)) return [];
  return readdirSync(dir).flatMap((entry) => {
    const full = join(dir, entry);
    if (statSync(full).isDirectory()) return walk(full);
    return /\.(ts|tsx)$/.test(entry) ? [full] : [];
  });
}

describe("retired orphans onda 289B lote 9", () => {
  it("keeps every retired orphan physically absent", () => {
    for (const file of retired) {
      expect(existsSync(join(ROOT, file)), file).toBe(false);
    }
  });

  it("keeps live code free of imports of retired orphans", () => {
    const stems = retired.map((file) =>
      file.replace(/\.(ts|tsx)$/, ""),
    );
    const offenders: string[] = [];
    for (const dir of ["src", "tests", "tools"]) {
      for (const full of walk(join(ROOT, dir))) {
        const rel = relative(ROOT, full);
        if (rel === SELF || retiredInPreviousLots.has(rel)) continue;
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
