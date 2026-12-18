import { beforeEach, describe, expect, it, vi } from "vitest";

const rpc = vi.hoisted(() => vi.fn());

vi.mock("@/integrations/supabase", () => ({ supabase: { rpc } }));
vi.mock("@/core/business/services/BusinessService", () => ({
  BusinessService: {
    getLaunchVisibleBusinessProfileIds: vi.fn(
      async (ids: string[]) => new Set(ids),
    ),
  },
}));

import { SpatialSearchService } from "../SpatialSearchService";

const center = { latitude: -12.9714, longitude: -38.5014 };

describe("SpatialSearchService fail-closed (onda 292B)", () => {
  const service = new SpatialSearchService();

  beforeEach(() => {
    rpc.mockReset();
    rpc.mockResolvedValue({ data: [], error: null });
  });

  it.each([
    ["latitude NaN", { latitude: Number.NaN, longitude: -38.5 }],
    ["longitude Infinity", { latitude: -12.97, longitude: Number.POSITIVE_INFINITY }],
  ])("rejeita centro com %s sem chamar o RPC", async (_label, badCenter) => {
    await expect(
      service.searchByRadius({ center: badCenter, radiusKm: 2, entityType: "business" }),
    ).rejects.toThrow(/inválid/i);
    expect(rpc).not.toHaveBeenCalled();
  });

  it.each([Number.NaN, Number.POSITIVE_INFINITY])(
    "rejeita raio não finito (%s) sem chamar o RPC",
    async (radiusKm) => {
      await expect(
        service.searchByRadius({ center, radiusKm, entityType: "business" }),
      ).rejects.toThrow(/raio inválido/i);
      expect(rpc).not.toHaveBeenCalled();
    },
  );

  it("rejeita bounds com NaN ou fora do intervalo WGS84 sem chamar o RPC", async () => {
    await expect(
      service.searchByBounds({
        bounds: { west: Number.NaN, south: -13, east: -38.4, north: -12.9 },
        entityType: "business",
      }),
    ).rejects.toThrow(/bounding box inválido/i);
    await expect(
      service.searchByBounds({
        bounds: { west: -999, south: -13, east: -38.4, north: -12.9 },
        entityType: "business",
      }),
    ).rejects.toThrow(/bounding box inválido/i);
    expect(rpc).not.toHaveBeenCalled();
  });

  it("normaliza offset inválido para 0 em vez de enviá-lo cru ao RPC", async () => {
    await service.searchByRadius({
      center,
      radiusKm: 2,
      entityType: "event",
      offset: -5,
    });
    expect(rpc).toHaveBeenCalledWith(
      "search_entities_by_radius",
      expect.objectContaining({ p_offset: 0 }),
    );
  });

  it("data null sem error não vira lista vazia (erro ≠ vazio)", async () => {
    rpc.mockResolvedValue({ data: null, error: null });
    await expect(
      service.searchByRadius({ center, radiusKm: 2, entityType: "event" }),
    ).rejects.toThrow(/resposta inválida/i);
  });

  it("calculateDistance rejeita retorno null/não finito em vez de fingir distância", async () => {
    rpc.mockResolvedValue({ data: null, error: null });
    await expect(service.calculateDistance(center, center)).rejects.toThrow(
      /resposta inválida/i,
    );
  });

  it("caminho válido continua retornando resultados mapeados", async () => {
    rpc.mockResolvedValue({
      data: [
        {
          id: "b1",
          name: "Padaria",
          latitude: -12.97,
          longitude: -38.5,
          distance_meters: 120,
          location_id: null,
          in_territory: true,
          slug: "padaria",
        },
      ],
      error: null,
    });
    await expect(
      service.searchByRadius({ center, radiusKm: 2, entityType: "business" }),
    ).resolves.toEqual([
      expect.objectContaining({ id: "b1", distance_meters: 120, slug: "padaria" }),
    ]);
  });
});
