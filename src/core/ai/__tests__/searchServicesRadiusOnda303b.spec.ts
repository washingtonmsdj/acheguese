import { beforeEach, describe, expect, it, vi } from "vitest";
import type { AIIntent } from "../domain/types";
import { SearchServicesActionHandler } from "../actions/SearchServicesActionHandler";

// Onda 303B (Busca) — residual da 301B: a busca IA de serviços ignorava
// radiusKm/coordenadas. "eletricista a 2 km" devolvia profissional de
// qualquer distância como se estivesse no raio pedido (sucesso falso de
// filtro), sem distância exibida. O handler de empresas já honra o raio
// explícito (301B); serviços agora passam latitude/longitude/radius_km
// ao contrato já declarado em ProfessionalFilters, com pool ampliado
// antes do corte de exibição.

const mocks = vi.hoisted(() => ({
  getProfessionals: vi.fn(),
}));

vi.mock("@/core/professional", () => ({
  ProfessionalService: {
    getProfessionals: mocks.getProfessionals,
  },
}));

const CENTER = { latitude: -12.97, longitude: -38.5 };

function professional(id: string, latitude: number, longitude: number) {
  return {
    profile_id: id,
    professional_data_id: `data-${id}`,
    name: `Prof ${id}`,
    category: "eletricista",
    description: "",
    logo_url: undefined,
    rating: 5,
    is_verified: false,
    is_accepting_clients: true,
    price_range: undefined,
    slug: undefined,
    geographic_path: undefined,
    latitude,
    longitude,
  };
}

function intent(radiusKm?: number): AIIntent {
  return {
    type: "service_search",
    query: "eletricista a 2 km",
    normalizedQuery: "eletricista",
    confidence: 0.8,
    filters: { tags: [], category: "eletricista", radiusKm },
    source: "ai",
  };
}

describe("busca IA de serviços honra radiusKm explícito (onda 303B)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("passa raio/coordenadas com pool 100, ordena por distância e exibe km", async () => {
    // Pool já filtrado pelo contrato (queries); ordem de rating, não distância.
    mocks.getProfessionals.mockResolvedValue([
      professional("longe", -12.955, -38.5), // ~1,7 km
      professional("perto", -12.968, -38.5), // ~0,2 km
    ]);

    // Shape {items,truncated} da onda 292B, já presente na árvore.
    const { items } = await new SearchServicesActionHandler().execute(intent(2), {
      territoryFilter: { scope: "location", location_id: "loc-1" },
      coordinates: CENTER,
    });

    expect(mocks.getProfessionals).toHaveBeenCalledWith(
      expect.objectContaining({
        latitude: CENTER.latitude,
        longitude: CENTER.longitude,
        radius_km: 2,
        limit: 100,
      }),
    );
    expect(items.map((item) => item.id)).toEqual(["perto", "longe"]);
    expect(items[0].distanceMeters).toBeGreaterThan(0);
    expect(items[0].distanceMeters).toBeLessThan(items[1].distanceMeters!);
    expect(items[0].badges.some((badge) => badge.endsWith(" km"))).toBe(true);
  });

  it("raio explícito sem coordenadas falha fechado, nunca busca sem raio", async () => {
    await expect(
      new SearchServicesActionHandler().execute(intent(2), {
        territoryFilter: { scope: "location", location_id: "loc-1" },
        coordinates: null,
      }),
    ).rejects.toThrow(/raio/i);
    expect(mocks.getProfessionals).not.toHaveBeenCalled();
  });

  it("sem radiusKm mantém a chamada atual, sem filtro espacial nem distância", async () => {
    mocks.getProfessionals.mockResolvedValue([
      professional("a", -12.9, -38.5),
    ]);

    const { items } = await new SearchServicesActionHandler().execute(intent(), {
      territoryFilter: { scope: "location", location_id: "loc-1" },
      coordinates: CENTER,
    });

    const [call] = mocks.getProfessionals.mock.calls;
    expect(call[0]).not.toHaveProperty("radius_km");
    expect(call[0]).not.toHaveProperty("limit");
    expect(items).toHaveLength(1);
    expect(items[0].distanceMeters).toBeUndefined();
  });
});
