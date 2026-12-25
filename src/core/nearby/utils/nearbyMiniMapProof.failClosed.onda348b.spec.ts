import { describe, expect, it } from "vitest";

import {
  proveNearbyCanonicalUrl,
  proveNearbyMiniMapBusinesses,
  proveNearbyMiniMapCenter,
  proveNearbyMiniMapRadiusKm,
} from "./nearbyMiniMapProof";

const validBusiness = {
  id: "business-1",
  name: "Pizzaria Central",
  category: "restaurant",
  distanceMeters: 120,
  latitude: -13.004,
  longitude: -38.459,
  canonicalUrl: "/ba/salvador/pituba/empresas/pizzaria-central",
  rating: 4.8,
  verified: true,
};

describe("proveNearbyMiniMapCenter", () => {
  it("só afirma centro WGS84 provado", () => {
    expect(
      proveNearbyMiniMapCenter({ latitude: -13.003, longitude: -38.458 }),
    ).toEqual({ latitude: -13.003, longitude: -38.458 });
    for (const bad of [
      null,
      undefined,
      "salvador",
      { latitude: 999, longitude: -38.458 },
      { latitude: -13.003, longitude: -999 },
      { latitude: Number.NaN, longitude: -38.458 },
      { latitude: "-13.003", longitude: -38.458 },
      { latitude: 0, longitude: 0 },
      {},
    ]) {
      expect(proveNearbyMiniMapCenter(bad)).toBeNull();
    }
  });
});

describe("proveNearbyMiniMapRadiusKm", () => {
  it("raio fora do domínio oferecido não vira zoom inventado", () => {
    expect(proveNearbyMiniMapRadiusKm(0.5)).toBe(0.5);
    expect(proveNearbyMiniMapRadiusKm(20)).toBe(20);
    for (const bad of [0, -1, 21, 999, Number.NaN, Number.POSITIVE_INFINITY, "5", null]) {
      expect(proveNearbyMiniMapRadiusKm(bad)).toBeNull();
    }
  });
});

describe("proveNearbyCanonicalUrl", () => {
  it("só caminho interno absoluto provado navega", () => {
    expect(proveNearbyCanonicalUrl(validBusiness.canonicalUrl)).toBe(
      validBusiness.canonicalUrl,
    );
    for (const bad of [
      "//evil.example/ba/salvador",
      "https://evil.example/ba",
      "javascript:alert(1)",
      "/ba\\salvador",
      "/ba/salvador?ref=1",
      "/ba/salvador#topo",
      "/ba//empresas/x",
      "/ba/../empresas/x",
      "/ba%2fsalvador",
      " /ba/salvador",
      "",
      "   ",
      null,
      42,
    ]) {
      expect(proveNearbyCanonicalUrl(bad)).toBeNull();
    }
  });
});

describe("proveNearbyMiniMapBusinesses", () => {
  it("empresa sem prova não vira marcador; distância/rating inválidos não são inventados", () => {
    const proven = proveNearbyMiniMapBusinesses([
      validBusiness,
      { ...validBusiness, id: "business-2", latitude: 999 },
      { ...validBusiness, id: "  ", name: "Sem id" },
      { ...validBusiness, id: "business-3", name: "undefined" },
      { ...validBusiness, id: "business-4", canonicalUrl: "//evil.example/x" },
      { ...validBusiness, id: "business-1", name: "Duplicada" },
      {
        ...validBusiness,
        id: "business-5",
        distanceMeters: -10,
        rating: 99,
        verified: "sim",
      },
      null,
      "lixo",
    ]);

    expect(proven.map((business) => business.id)).toEqual([
      "business-1",
      "business-5",
    ]);
    expect(proven[1]).toMatchObject({
      distanceMeters: null,
      rating: 0,
      verified: false,
    });
  });

  it("limite de marcadores corta depois da prova, não antes", () => {
    const invalid = Array.from({ length: 30 }, (_, index) => ({
      ...validBusiness,
      id: `invalid-${index}`,
      latitude: 999,
    }));
    const valid = Array.from({ length: 35 }, (_, index) => ({
      ...validBusiness,
      id: `valid-${index}`,
    }));

    const proven = proveNearbyMiniMapBusinesses([...invalid, ...valid]);

    expect(proven).toHaveLength(30);
    expect(proven[0].id).toBe("valid-0");
    expect(proveNearbyMiniMapBusinesses("não-array")).toEqual([]);
  });
});
