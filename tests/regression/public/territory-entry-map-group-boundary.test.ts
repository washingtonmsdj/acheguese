import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const ROOT = process.cwd();

function read(relativePath: string): string {
  return fs.readFileSync(path.join(ROOT, relativePath), "utf8");
}

describe("Territory entry map group boundary", () => {
  it("resolves the launch Complexo through the territorial group owner", () => {
    // A resolucao do grupo saiu da pagina de entrada para o hook de rota;
    // a pagina so le o fallback estatico p/ membros/labels, sem servico.
    const hook = read("src/core/routing/hooks/useResolveTerritoryFromUrl.ts");
    expect(hook).toContain("territorialGroupService");
    expect(hook).toContain("territorialGroupService.getGroupBySlugAndCity(");
    expect(hook).toContain(
      "territorialGroupService.getGroupWithMembers(groupCandidate.id)",
    );
    expect(hook).toContain('resolved: { kind: "group", group: withMembers }');

    const entry = read("src/app/pages/TerritoryEntryPage.tsx");
    expect(entry).toContain("const launchTerritory = resolvePublicTerritoryFallback({");
    expect(entry).not.toContain("territorialGroupService");

    const portal = read("src/app/pages/TerritoryPortalPage.tsx");
    expect(portal).toContain("resolvedTerritory={resolvedTerritory}");
  });

  it("passes the resolved group to the polygon owner and fits the map to its bounds", () => {
    const wrapper = read(
      "src/app/components/territory-vivo/TerritoryEntryMap.tsx",
    );
    expect(wrapper).toContain("resolvedTerritory={resolvedTerritory}");

    const source = read(
      "src/app/components/territory-vivo/TerritoryEntryMapRuntime.tsx",
    );
    expect(source).toContain("resolvedTerritory ??");
    expect(source).toContain("useTerritoryPolygon(resolved, {");
    expect(source).toContain("territoryPolygons={entryPolygons}");
    expect(source).toContain("fitTerritoryBounds={entryPolygons.length > 0}");
    expect(source).toContain("lineWidth: 4");
  });
});
