import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

const root = resolve(__dirname, "../..");
const read = (path: string) => readFileSync(resolve(root, path), "utf8");

describe("MVP territorial home ownership", () => {
  it("routes territory indexes directly to the canonical Home", () => {
    const routes = read("src/app/routes/sections/AppLayoutRoutes.tsx");

    expect(routes).toContain('import TerritoryHomePage from "@/app/pages/TerritoryHomePage"');
    expect(routes).toContain("element={<TerritoryHomePage />}");
    expect(routes).not.toContain("TerritorialIndexPage");

    const owner = read("src/app/pages/TerritoryHomePage.tsx");
    // Import virou multiline (type TerritoryPortalView junto).
    expect(owner).toContain("import TerritoryPortalPage, {");
    expect(owner).toContain('from "@/app/pages/TerritoryPortalPage"');
    expect(owner).toContain("<TerritoryPortalPage");
    expect(owner).toContain("useTerritorialContext()");
    // TERRITORY_CONFIG só rotula cidade/UF do launch; a identidade do
    // território exibido vem do contexto resolvido, não de config estática.
    expect(owner).toContain("TERRITORY_CONFIG.launch.name");
    expect(owner).toContain(
      'resolved.kind === "group" ? resolved.group.name : resolved.location.name',
    );
  });

  it("keeps the retired multi-domain territorial landing out of runtime", () => {
    for (const retired of [
      "src/core/routing/components/TerritorialIndexPage.tsx",
      "src/core/routing/components/TerritorialLandingPage.tsx",
      "src/core/landing/hooks/useLandingFeatured.ts",
      "src/core/landing/hooks/createLandingFeaturedService.ts",
      "src/app/features/landing/index.ts",
      "src/app/features/landing/services/index.ts",
      "src/core/landing/index.ts",
      "src/core/landing/services/index.ts",
    ]) {
      expect(existsSync(resolve(root, retired))).toBe(false);
    }
  });
});
