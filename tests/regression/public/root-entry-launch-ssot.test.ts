import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const ROOT = process.cwd();
const read = (filePath: string) => fs.readFileSync(path.join(ROOT, filePath), "utf8");

describe("public root launch territory SSOT", () => {

  it("derives short launch copy from group presentation metadata", () => {
    const fallbacks = read("src/core/routing/utils/publicTerritoryFallbacks.ts");

    expect(fallbacks).toContain('const PUBLIC_ARTICLE_KEY = "public_article";');
    expect(fallbacks).toContain('[PUBLIC_LABEL_KEY]: "Complexo"');
    expect(fallbacks).toContain('[PUBLIC_ARTICLE_KEY]: "o"');
    expect(fallbacks).toContain(
      "export function getPublicTerritoryGroupPresentation",
    );

  });

  it("keeps the root map fallback on canonical map defaults", () => {
    const runtime = read(
      "src/app/components/territory-vivo/TerritoryEntryMapRuntime.tsx",
    );

    expect(runtime).toContain(
      'import { MAP_DEFAULT_COORDINATES } from "@/shared/config/mapDefaults";',
    );
    expect(runtime).toContain("center: MAP_DEFAULT_COORDINATES");
    expect(runtime).not.toContain("SALVADOR_VIEWPORT");
    expect(runtime).not.toContain("latitude: -12.95");
    expect(runtime).not.toContain("longitude: -38.48");
  });

  it("keeps territory context in the map heading and fallback messaging", () => {
    const runtime = read(
      "src/app/components/territory-vivo/TerritoryEntryMapRuntime.tsx",
    );
    const wrapper = read(
      "src/app/components/territory-vivo/TerritoryEntryMap.tsx",
    );

    expect(runtime).not.toContain("entry-map-label");
    expect(runtime).not.toContain("formatCityContext");
    expect(runtime).toContain("entrando em {territoryLabel} normalmente");
    expect(runtime).toContain("contorno aproximado ou incompleto de {territoryLabel}");
    expect(runtime).not.toContain("<small>Salvador · BA</small>");

    expect(wrapper).toContain("function resolveTerritoryLabel(");
    expect(wrapper).toContain("return resolvedTerritory.group.name;");
    expect(wrapper).toContain("return resolvedTerritory.location.name;");
    expect(wrapper).toContain('return city?.name ?? "Território";');
    expect(wrapper).not.toContain('label ?? "Complexo do Nordeste de Amaralina"');
  });

  it("settles aria-busy when the basemap is usable or the timeout fallback becomes final", () => {
    const runtime = read(
      "src/app/components/territory-vivo/TerritoryEntryMapRuntime.tsx",
    );

    expect(runtime).toContain(
      "const mapRegionBusy = !mapUnavailable && !mapReady;",
    );
    expect(runtime).toContain("aria-busy={mapRegionBusy}");
    expect(runtime).toContain("Mapa pronto. Carregando limite oficial...");
    expect(runtime).not.toContain(
      "aria-busy={!mapReady || isLoading || !boundaryStarted || isBoundaryLoading}",
    );
  });

  it("makes a slow official boundary non-blocking while it keeps loading in background", () => {
    const runtime = read(
      "src/app/components/territory-vivo/TerritoryEntryMapRuntime.tsx",
    );

    expect(runtime).toContain("!boundarySlow &&");
    expect(runtime).toContain("boundarySlow ? (");
    expect(runtime).toContain("Mapa pronto. Limite oficial ainda carregando.");
    expect(runtime).toContain("segue sendo buscado em segundo plano, sem usar aproximação");
    expect(runtime).not.toContain(
      'boundarySlow ? "Mapa aberto. Limite oficial ainda carregando." : "Mapa pronto. Carregando limite oficial..."',
    );
  });
});
