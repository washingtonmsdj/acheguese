import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const ROOT = process.cwd();

// Onda 283B (legados lote 4): órfãos provados em efaa193 — 0 importadores
// de produção no import graph e 0 referências (símbolo/basename/path) em
// src/tests/tools via git grep, fora das áreas ativas das ondas 283A/B.
// SSOT sem legado: apagados, sem shim; guard impede o retorno (padrão 280/282).
const RETIRED = [
  "src/shared/components/standalone/StandaloneAbout.tsx",
  "src/shared/components/standalone/StandaloneFooter.tsx",
  "src/shared/components/standalone/StandaloneNav.tsx",
  "src/shared/components/standalone/StandaloneContactBar.tsx",
  "src/shared/components/standalone/StandaloneHero.tsx",
  "src/shared/components/onboarding/NeighborhoodSelector.tsx",
  "src/shared/components/onboarding/PopulationBanner.tsx",
  "src/shared/components/onboarding/OnboardingFooter.tsx",
  "src/shared/components/onboarding/OnboardingHeader.tsx",
  "src/core/alerts/components/AlertForm.tsx",
  "src/core/alerts/components/AlertCard.tsx",
  "src/core/alerts/components/AlertConfirmButton.tsx",
  "src/core/alerts/components/AlertResolveButton.tsx",
  "src/modules/guide/components/TouristPointRouteResolver.tsx",
  "src/modules/guide/components/TouristPointDetailHeader.tsx",
  "src/modules/guide/components/NearbyBusinessCard.tsx",
  "src/shared/components/form/LocationAutocomplete.tsx",
  "src/shared/components/LocationButton.tsx",
  "src/core/territorial/components/TerritoryAIContentSection.tsx",
  "src/core/guide/tourist-points/hooks/useTouristPointsSpatial.ts",
  "src/shared/components/ui/sidebar-maker.tsx",
  "src/core/billing/hooks/useCatalog.ts",
  "src/core/telemetry/services/ApplicationLogService.ts",
  "src/core/territorial/highlights/useTerritorialHighlights.ts",
  "src/shared/types/map.ts",
  "src/shared/types/moderation.ts",
  "src/shared/types/feed.ts",
  "src/shared/types/notification.ts",
  "src/shared/components/drawer/CommentItem.tsx",
] as const;

const RETIRED_SYMBOLS = [
  "StandaloneAbout",
  "StandaloneFooter",
  "StandaloneNav",
  "StandaloneContactBar",
  "StandaloneHero",
  "NeighborhoodSelector",
  "PopulationBanner",
  "OnboardingFooter",
  "OnboardingHeader",
  "AlertForm",
  "AlertConfirmButton",
  "AlertResolveButton",
  "TouristPointRouteResolver",
  "TouristPointDetailHeader",
  "LocationAutocomplete",
  "LocationButton",
  "TerritoryAIContentSection",
  "useTouristPointsSpatial",
  "useCatalog",
  "ApplicationLogService",
  "useTerritorialHighlights",
] as const;

function* sourceFiles(dir: string): Generator<string> {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) yield* sourceFiles(full);
    else if (/\.(ts|tsx)$/.test(entry.name)) yield full;
  }
}

describe("retired orphans (onda 283B legados lote 4)", () => {
  it("keeps callerless legacy files deleted", () => {
    for (const relativePath of RETIRED) {
      expect(fs.existsSync(path.join(ROOT, relativePath)), relativePath).toBe(
        false,
      );
    }
  });

  it("does not reintroduce retired symbols anywhere in src", () => {
    const offenders: string[] = [];
    for (const file of sourceFiles(path.join(ROOT, "src"))) {
      const content = fs.readFileSync(file, "utf8");
      for (const symbol of RETIRED_SYMBOLS) {
        if (new RegExp(`\\b${symbol}\\b`).test(content)) {
          offenders.push(`${path.relative(ROOT, file)}: ${symbol}`);
        }
      }
    }
    expect(offenders).toEqual([]);
  });
});
