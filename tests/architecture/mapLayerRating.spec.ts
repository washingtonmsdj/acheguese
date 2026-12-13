import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { toTouristPointDisplay } from "@/modules/guide/types/presentation";
import type { TouristPoint } from "@/core/guide/tourist-points/types";

/**
 * Onda 7: rating cru nas camadas do mapa e na landing alimentava
 * marcador/card — 99/NaN/negativo exibido como avaliação real.
 * Fronteira normaliza pelo SSOT nearbyRating (inválido = 0).
 */
const BOUNDARY_FILES = [
  "src/core/maps/services/MapLayerRuntimeService.ts",
  "src/core/maps/services/MapServicesLayerRuntimeService.ts",
  "src/core/maps/services/MapGastronomyLayerRuntimeService.ts",
  "src/core/business/services/BusinessMapQueryService.ts",
  "src/core/landing/services/LandingFeaturedService.ts",
];

describe("rating fail-closed nas camadas do mapa/landing (onda 7)", () => {
  it("nenhuma fronteira propaga rating cru (?? 0 ou direto)", () => {
    for (const file of BOUNDARY_FILES) {
      const source = readFileSync(join(process.cwd(), file), "utf8");
      expect(source, file).not.toMatch(/rating:\s*row\.rating \?\? 0/);
      expect(source, file).not.toMatch(/rating:\s*business\.rating,/);
      expect(source, file).toContain("normalizeNearbyRating");
    }
  });

  it("guia: rating inválido vira 0, válido preserva", () => {
    const base = { id: "p1", name: "Mirante" } as unknown as TouristPoint;
    const withRating = (rating: unknown) =>
      toTouristPointDisplay({ ...base, rating } as TouristPoint).rating;
    expect(withRating(99)).toBe(0);
    expect(withRating(Number.NaN)).toBe(0);
    expect(withRating(-2)).toBe(0);
    expect(withRating("4.5")).toBe(0);
    expect(withRating(4.5)).toBe(4.5);
    expect(withRating(undefined)).toBe(0);
  });
});
