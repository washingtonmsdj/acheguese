import { describe, expect, it } from "vitest";
import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";

const ROOT = process.cwd();

// Onda 284B, legados lote 5: arquivos provados órfãos por import graph
// (zero importador vivo, zero rota/registry, zero teste dependente;
// referências textuais restantes só em docs/10-archive). Inclui filhos
// transitivos que só eram importados pelos órfãos acima. Não ressuscitar:
// superfície nova nasce no módulo dono atual, sem legado.
const retired = [
  "src/core/location/hooks/useTerritoryResolutionLevel.ts",
  "src/modules/classifieds/components/CLASSIFICADO_CARD_REDESIGN.md",
  "src/modules/classifieds/components/ClassificadoCard.tsx",
  "src/modules/classifieds/components/ClassificadoFilters.tsx",
  "src/modules/classifieds/components/ClassificadoGrid.tsx",
  "src/modules/classifieds/components/ClassificadoHeader.tsx",
  "src/modules/classifieds/components/ClassificadosContent.tsx",
  "src/modules/classifieds/components/PhotoUploader.tsx",
  "src/modules/classifieds/components/SuggestedAds.tsx",
  "src/modules/classifieds/components/detail/AdActions.tsx",
  "src/modules/classifieds/components/detail/AdBreadcrumb.tsx",
  "src/modules/classifieds/components/detail/AdGallery.tsx",
  "src/modules/classifieds/components/detail/AdHeader.tsx",
  "src/modules/classifieds/components/detail/ClassifiedTrustFeedbackPanel.tsx",
  "src/modules/classifieds/components/detail/DeleteDialog.tsx",
  "src/modules/classifieds/components/detail/SimilarAds.tsx",
  "src/modules/classifieds/components/detail/StatusSelector.tsx",
  "src/modules/classifieds/hooks/useSellerReputation.ts",
  "src/modules/community-events/components/EventsMap.tsx",
  "src/modules/mobility/components/DriverLocationSender.tsx",
  "src/modules/mobility/components/DriverPublicReputation.tsx",
  "src/modules/mobility/components/MobilityRolloutGate.tsx",
  "src/modules/mobility/components/community/CommunityRideFeed.tsx",
  "src/modules/mobility/components/community/CommunityRidePost.tsx",
  "src/modules/mobility/components/community/PostToRideModal.tsx",
  "src/modules/mobility/components/community/ReportPostModal.tsx",
  "src/modules/mobility/components/driver/DriverTabs.tsx",
  "src/modules/mobility/components/landing/QuickActionCard.tsx",
  "src/modules/mobility/components/landing/StatsRow.tsx",
  "src/modules/mobility/components/passenger/RideTracker.tsx",
  "src/modules/mobility/hooks/useCommunityPosts.ts",
  "src/modules/mobility/hooks/useDriverCompleteProfile.ts",
  "src/modules/mobility/hooks/useMobilityConversations.ts",
  "src/modules/mobility/hooks/useMobilityLocation.ts",
  "src/modules/mobility/hooks/useMobilityRollout.ts",
  "src/modules/mobility/hooks/usePassengerRating.ts",
  "src/modules/mobility/hooks/useRideOperations.ts",
  "src/modules/professionals/services/components/ProfessionalDetails.tsx",
  "src/modules/professionals/services/components/ProfessionalHeader.tsx",
  "src/modules/professionals/services/components/ProfessionalReviewForm.tsx",
  "src/modules/professionals/services/components/ProfessionalReviewsList.tsx",
  "src/modules/professionals/services/components/ServiceCategories.tsx",
  "src/modules/professionals/services/components/ServicesList.tsx",
  "src/modules/professionals/services/hooks/useProfessionalReviews.ts",
];

const retiredBasenames = [
  "AdActions",
  "AdBreadcrumb",
  "AdGallery",
  "AdHeader",
  "ClassificadoCard",
  "ClassificadoFilters",
  "ClassificadoGrid",
  "ClassificadoHeader",
  "ClassificadosContent",
  "ClassifiedTrustFeedbackPanel",
  "CommunityRideFeed",
  "CommunityRidePost",
  "DeleteDialog",
  "DriverLocationSender",
  "DriverPublicReputation",
  "DriverTabs",
  "EventsMap",
  "MobilityRolloutGate",
  "PhotoUploader",
  "PostToRideModal",
  "ProfessionalDetails",
  "ProfessionalHeader",
  "ProfessionalReviewForm",
  "ProfessionalReviewsList",
  "QuickActionCard",
  "ReportPostModal",
  "RideTracker",
  "ServiceCategories",
  "ServicesList",
  "SimilarAds",
  "StatsRow",
  "StatusSelector",
  "SuggestedAds",
  "useCommunityPosts",
  "useDriverCompleteProfile",
  "useMobilityConversations",
  "useMobilityLocation",
  "useMobilityRollout",
  "usePassengerRating",
  "useProfessionalReviews",
  "useRideOperations",
  "useSellerReputation",
  "useTerritoryResolutionLevel",
];

const scanDirs = [
  "src/modules/classifieds",
  "src/modules/mobility",
  "src/modules/professionals",
  "src/modules/community-events",
  "src/core/location",
  "src/app/routes",
];

function walk(dir: string): string[] {
  const out: string[] = [];
  for (const entry of readdirSync(dir)) {
    const full = join(dir, entry);
    if (statSync(full).isDirectory()) out.push(...walk(full));
    else if (/\.(ts|tsx)$/.test(entry)) out.push(full);
  }
  return out;
}

describe("onda 284B legados lote 5: órfãos aposentados", () => {
  it("keeps proven orphans retired", () => {
    for (const relativePath of retired) {
      expect(existsSync(join(ROOT, relativePath)), relativePath).toBe(false);
    }
  });

  it("no live module imports a retired basename", () => {
    const importPattern = new RegExp(
      `(?:from|import|require)\\s*\\(?\\s*["'][^"']*/(?:${retiredBasenames.join("|")})(?:\\.tsx?)?["']`,
    );
    for (const dir of scanDirs) {
      for (const file of walk(join(ROOT, dir))) {
        const source = readFileSync(file, "utf8");
        expect(importPattern.test(source), file).toBe(false);
      }
    }
  });
});
