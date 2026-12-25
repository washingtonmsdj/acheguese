import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

function readProjectFile(path: string): string {
  return readFileSync(resolve(path), "utf8");
}

describe("public federated search route", () => {
  it("keeps public navigation and SEO pointing to /busca", () => {
    const navigationModes = readProjectFile(
      "src/core/navigation/territoryNavigationModes.ts",
    );
    const appUrls = readProjectFile("src/core/routing/hooks/useAppUrls.ts");
    const jsonLd = readProjectFile("src/shared/utils/seo/jsonLd.ts");

    expect(navigationModes).toContain("buildModuleTerritoryUrl(MODULE_SLUGS.search");
    expect(navigationModes).not.toContain("`/buscar${activeCityBase}`");
    expect(navigationModes).not.toContain("`/buscar/${communityContext.state}");
    // /buscar era um protótipo; a busca tem um endereço só.
    expect(
      readProjectFile("src/app/routes/sections/AppLayoutRoutes.tsx"),
    ).not.toContain("buscar");
    expect(appUrls).toContain("search: buildModuleTerritoryUrl(MODULE_SLUGS.search, cityBase)");
    expect(jsonLd).toContain("/busca?q={search_term_string}");
  });
});
