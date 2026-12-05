import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const ROOT = process.cwd();

function read(relativePath: string): string {
  return fs.readFileSync(path.join(ROOT, relativePath), "utf8");
}

describe("official Complexo boundary on public entry", () => {
  it("keeps the fallback group aligned with all four official neighborhoods", () => {
    const source = read("src/core/routing/utils/publicTerritoryFallbacks.ts");

    expect(source).toContain('slug: "nordeste-de-amaralina"');
    expect(source).toContain('slug: "santa-cruz"');
    expect(source).toContain('slug: "vale-das-pedrinhas"');
    expect(source).toContain('slug: "chapada-do-rio-vermelho"');
    expect(source).toContain("sourceObjectId: 112");
    expect(source).toContain("sourceObjectId: 142");
    expect(source).toContain("sourceObjectId: 163");
    expect(source).toContain("sourceObjectId: 54");
    expect(source).toContain("GeoSalvador bairros_app_dados_2010_e_2022");
    expect(source).not.toContain("fallback_boundary_rings");
    expect(source).not.toContain("nordesteDeAmaralinaBoundaryRing");
  });

  it("never renders a partial group boundary as the Complexo perimeter", () => {
    const source = read(
      "src/app/components/territory-vivo/TerritoryEntryMapRuntime.tsx",
    );

    expect(source).toContain("hasCompleteGroupBoundary");
    expect(source).toContain("resolved.group.members.every");
    expect(source).toContain("hasCompleteGroupBoundary ? polygons : []");
    expect(source).toContain(
      "Não exibimos contorno aproximado ou incompleto de {territoryLabel}.",
    );
  });

  it("includes active neighborhoods in public routing without widening the launch city", () => {
    const locations = read(
      "src/core/location/services/LocationsReadService.ts",
    );
    expect(locations).toContain(
      '.in("type", ["city", "district", "neighborhood"])',
    );
    expect(locations).toContain('.eq("status", "active")');

    const sitemap = read("src/core/routing/seo/generateSitemap.ts");
    expect(sitemap).toContain(
      "if (!publicPath.startsWith(`${launchCityPath}/`)) return false;",
    );
    expect(sitemap).toContain(
      "return LAUNCH_COMMUNITY_MEMBER_SLUGS.includes(slug);",
    );

    expect(sitemap).toContain(
      "if (member.parent_id !== group.anchor_city_id) return false;",
    );
    expect(sitemap).toContain(
      "geoPathToPublicUrl(member.geographic_path).startsWith(launchCityPrefix)",
    );
    expect(sitemap).toContain(
      "const launchCityMember = findLaunchCityGroupMember(group, launchCityPath);",
    );
    expect(sitemap).not.toContain("const firstMember = group.members");

    const sitemapXml = read("public/sitemap.xml");
    const officialNeighborhoods = [
      "chapada-do-rio-vermelho",
      "nordeste-de-amaralina",
      "santa-cruz",
      "vale-das-pedrinhas",
    ];
    for (const slug of officialNeighborhoods) {
      const base = `https://acheguese.com.br/ba/salvador/${slug}`;
      expect(sitemapXml).toContain(`<loc>${base}</loc>`);
      expect(sitemapXml).toContain(`<loc>${base}/empresas</loc>`);
      expect(sitemapXml).toContain(`<loc>${base}/mapa</loc>`);
    }
    expect(sitemapXml).toContain(
      "<loc>https://acheguese.com.br/ba/salvador/complexo-do-nordeste-de-amaralina</loc>",
    );
    expect(sitemapXml).not.toContain("https://acheguese.com.br/pe/");
    expect(sitemapXml).not.toContain("https://acheguese.com.br/pr/");
    expect(sitemapXml).not.toContain("https://acheguese.com.br/br/");
  });
});
