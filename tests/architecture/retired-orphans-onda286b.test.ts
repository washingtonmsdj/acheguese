import { describe, expect, it } from "vitest";
import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import { join, relative } from "node:path";

const ROOT = process.cwd();
const SELF = "tests/architecture/retired-orphans-onda286b.test.ts";

// Onda 286B, legados lote 7: arquivos provados órfãos por import graph
// e busca de stem/símbolo em src/tests/tools/public (zero importador
// vivo, zero rota/registry, zero referência string; cascatas incluídas:
// FormField só servia ContactFields e PlanChangeValidator core+facade
// só servia PlanChangeConfirmationModal, com a entrada morta removida
// de g3-owner-facades). Não ressuscitar: superfície nova nasce no
// módulo dono atual, sem legado.
const retired = [
  "src/core/admin/services/PlanChangeValidator.ts",
  "src/core/maps/hooks/useCityNeighborhoodsPolygons.d.ts",
  "src/core/maps/hooks/useCityNeighborhoodsPolygons.ts",
  "src/core/profiles/hooks/useProfileLocation.ts",
  "src/core/residence/config/residenceAddressPolicy.ts",
  "src/core/routing/config/territorialLanding.limits.ts",
  "src/core/routing/hooks/useCommunityNavigationContext.ts",
  "src/modules/admin/components/NamingPatternValidator.tsx",
  "src/modules/admin/components/PlanChangeConfirmationModal.tsx",
  "src/modules/admin/components/SSOTDashboard.tsx",
  "src/modules/admin/services/PlanChangeValidator.ts",
  "src/modules/business/hooks/useBusinessData.ts",
  "src/modules/business/hooks/useBusinessSimilar.ts",
  "src/modules/business/hooks/usePremiumBusinesses.ts",
  "src/modules/profile/components/CivicEngagementCard.tsx",
  "src/modules/profile/components/ResidentVerificationCard.tsx",
  "src/modules/profile/components/edit-form/ContactFields.tsx",
  "src/modules/profile/components/edit-form/FormActions.tsx",
  "src/modules/profile/components/edit-form/FormField.tsx",
  "src/modules/profile/components/sections/PasswordSection.tsx",
  "src/shared/constants/businessConstants.ts",
];

function walk(dir: string): string[] {
  if (!existsSync(dir)) return [];
  return readdirSync(dir).flatMap((entry) => {
    const full = join(dir, entry);
    if (statSync(full).isDirectory()) return walk(full);
    return /\.(ts|tsx|css)$/.test(entry) ? [full] : [];
  });
}

describe("retired orphans onda 286B lote 7", () => {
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
