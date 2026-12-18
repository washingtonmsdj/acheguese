import { describe, expect, it } from "vitest";
import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import { join, relative } from "node:path";

const ROOT = process.cwd();
const SELF = "tests/architecture/retired-orphans-onda285b.test.ts";

// Onda 285B, legados lote 6: arquivos provados órfãos por import graph
// (zero importador vivo, zero rota/registry; referências restantes só
// em testes-string de arquitetura/SEO/visual, ajustados removendo só
// a entrada morta e mantendo os gates vivos). Não ressuscitar:
// superfície nova nasce no módulo dono atual, sem legado.
const retired = [
  "src/app/components/AppBootstrapLoader.tsx",
  "src/core/guide/tourist-points/constants/nearby.ts",
  "src/core/guide/tourist-points/hooks/useNearbyBusinesses.ts",
  "src/core/location/hooks/useLocation.ts",
  "src/core/location/hooks/useLocationsOptimized.ts",
  "src/core/maps/components/NeighborhoodTerritoryArt.tsx",
  "src/core/maps/components/v3/RouteLayer.tsx",
  "src/core/maps/services/MapClassifiedsLayerRuntimeService.ts",
  "src/core/maps/services/MapGastronomyLayerRuntimeService.ts",
  "src/core/maps/services/MapLayerRuntimeService.ts",
  "src/core/maps/services/MapServicesLayerRuntimeService.ts",
  "src/core/territorial/hooks/useTerritoryStats.ts",
  "src/modules/community-events/components/EventsErrorBoundary.tsx",
  "src/modules/guide/components/GuideSidebarItem.tsx",
  "src/modules/mobility/components/GeolocationButton.tsx",
  "src/modules/mobility/components/driver/DriverRealtimeStatus.tsx",
  "src/modules/mobility/components/driver/DriverStatsPanel.tsx",
  "src/shared/design-system/contentCategories.ts",
];

function walk(dir: string): string[] {
  if (!existsSync(dir)) return [];
  return readdirSync(dir).flatMap((entry) => {
    const full = join(dir, entry);
    if (statSync(full).isDirectory()) return walk(full);
    return /\.(ts|tsx|css)$/.test(entry) ? [full] : [];
  });
}

describe("retired orphans onda 285B lote 6", () => {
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
