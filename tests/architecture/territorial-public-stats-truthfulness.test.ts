import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

const ROOT = resolve(__dirname, "../..");
const read = (path: string) => readFileSync(resolve(ROOT, path), "utf8");

describe("territorial public stats truthfulness", () => {
  it("never estimates school counts from population", () => {
    // useTerritoryStats.ts era órfão, aposentado na onda 285B lote 6.
    const landingStats = read(
      "src/core/landing/services/LandingFeaturedService.ts",
    );

    expect(landingStats).toContain('"education_profiles"');
    expect(landingStats).toContain('.eq("institution_type", "school")');
    expect(landingStats).toContain('.eq("status", "published")');
  });

  it("keeps the active territorial home free of fabricated legacy counters", () => {
    const home = read("src/app/pages/TerritoryHomePage.tsx");

    expect(home).not.toContain("stats.schools");
    expect(home).not.toContain("territoryStats");
    expect(home).not.toContain(">Linhas</p>");
  });
});
