import { beforeEach, describe, expect, it, vi } from "vitest";

type QueryConfig = {
  queryKey: unknown[];
  queryFn: () => Promise<unknown>;
  enabled: boolean;
};
const hoisted = vi.hoisted(() => ({
  captured: null as QueryConfig | null,
  service: {
    searchByRadius: vi.fn(async () => [{ id: "r1" }]),
    searchByBounds: vi.fn(async () => [{ id: "b1" }]),
    searchHybrid: vi.fn(async () => [{ id: "h1" }]),
  },
}));
const service = hoisted.service;
const capturedRef = hoisted;
const captured = () => hoisted.captured;

vi.mock("@tanstack/react-query", () => ({
  useQuery: (config: QueryConfig) => {
    hoisted.captured = config;
    return config;
  },
}));
vi.mock("../services/SpatialSearchService", () => ({
  spatialSearchService: hoisted.service,
}));

import {
  useNearbyEntities,
  useSpatialSearchByBounds,
  useSpatialSearchByRadius,
  useSpatialSearchHybrid,
} from "./useSpatialSearch";

const CENTER = { latitude: -12.9714, longitude: -38.5014 };
const asAny = (v: unknown) => v as never;

beforeEach(() => {
  capturedRef.captured = null;
  vi.clearAllMocks();
});

describe("useSpatialSearch fail-closed (onda 327B)", () => {
  it("busca por raio válida passa intacta ao serviço", async () => {
    useSpatialSearchByRadius({
      center: CENTER, radiusKm: 2, entityType: "business",
      locationId: "loc-1", limit: 20, offset: 0,
    });
    expect(captured()?.enabled).toBe(true);
    await expect(captured()!.queryFn()).resolves.toEqual([{ id: "r1" }]);
    expect(service.searchByRadius).toHaveBeenCalledWith({
      center: CENTER, radiusKm: 2, entityType: "business",
      locationId: "loc-1", limit: 20, offset: 0,
    });
  });

  it.each([
    ["centro 0,0 (sentinela)", { latitude: 0, longitude: 0 }],
    ["latitude impossível", { latitude: 999, longitude: -38.5 }],
    ["longitude NaN", { latitude: -12.9, longitude: NaN }],
    ["centro ausente", null],
    ["coordenada string", { latitude: "-12.97", longitude: -38.5 }],
  ])("%s não busca: erro honesto, serviço não chamado", async (_n, center) => {
    useSpatialSearchByRadius(asAny({ center, radiusKm: 2, entityType: "business" }));
    expect(captured()?.enabled).toBe(true);
    await expect(captured()!.queryFn()).rejects.toThrow();
    expect(service.searchByRadius).not.toHaveBeenCalled();
  });

  it.each([
    ["raio zero", { radiusKm: 0 }],
    ["raio negativo", { radiusKm: -1 }],
    ["raio NaN", { radiusKm: NaN }],
    ["entidade desconhecida", { entityType: "spaceship" }],
    ["limit zero", { limit: 0 }],
    ["offset negativo", { offset: -1 }],
    ["locationId em branco", { locationId: "  " }],
  ])("%s não busca nem inventa default", async (_n, patch) => {
    useSpatialSearchByRadius(asAny({
      center: CENTER, radiusKm: 2, entityType: "business", ...patch,
    }));
    await expect(captured()!.queryFn()).rejects.toThrow();
    expect(service.searchByRadius).not.toHaveBeenCalled();
  });

  it("enabled=false desabilita sem erro; enabled malformado não habilita busca", async () => {
    useSpatialSearchByRadius({
      center: { latitude: 0, longitude: 0 }, radiusKm: 2,
      entityType: "business", enabled: false,
    });
    expect(captured()?.enabled).toBe(false);

    useSpatialSearchByRadius(asAny({
      center: CENTER, radiusKm: 2, entityType: "business", enabled: "false",
    }));
    await expect(captured()!.queryFn()).rejects.toThrow();
    expect(service.searchByRadius).not.toHaveBeenCalled();
  });

  it("bounds invertidos/inválidos não buscam; válidos passam", async () => {
    useSpatialSearchByBounds(asAny({
      bounds: { west: -38.48, south: -12.96, east: -38.52, north: -12.98 },
      entityType: "business",
    }));
    await expect(captured()!.queryFn()).rejects.toThrow();
    expect(service.searchByBounds).not.toHaveBeenCalled();

    const bounds = { west: -38.52, south: -12.98, east: -38.48, north: -12.96 };
    useSpatialSearchByBounds({ bounds, entityType: "business", limit: 100 });
    await expect(captured()!.queryFn()).resolves.toEqual([{ id: "b1" }]);
    expect(service.searchByBounds).toHaveBeenCalledWith({
      bounds, entityType: "business", locationId: undefined, limit: 100,
    });
  });

  it("híbrida deduplica territórios e recusa id em branco/não-array", async () => {
    useSpatialSearchHybrid({
      center: CENTER, radiusKm: 5, entityType: "business",
      locationIds: ["loc-1", "loc-1", "loc-2"],
    });
    await expect(captured()!.queryFn()).resolves.toEqual([{ id: "h1" }]);
    expect(service.searchHybrid).toHaveBeenCalledWith(expect.objectContaining({
      locationIds: ["loc-1", "loc-2"],
    }));

    useSpatialSearchHybrid(asAny({
      center: CENTER, radiusKm: 5, entityType: "business", locationIds: [" "],
    }));
    await expect(captured()!.queryFn()).rejects.toThrow();
    expect(service.searchHybrid).toHaveBeenCalledTimes(1);
  });

  it("useNearbyEntities: localização ausente desabilita (não busca em 0,0); raio 0 não vira default", async () => {
    useNearbyEntities(asAny({ userLocation: undefined, entityType: "business" }));
    expect(captured()?.enabled).toBe(false);

    useNearbyEntities({ userLocation: null, entityType: "business" });
    expect(captured()?.enabled).toBe(false);

    useNearbyEntities({ userLocation: CENTER, entityType: "business", radiusKm: 0 });
    await expect(captured()!.queryFn()).rejects.toThrow();
    expect(service.searchByRadius).not.toHaveBeenCalled();

    useNearbyEntities({ userLocation: CENTER, entityType: "business" });
    await expect(captured()!.queryFn()).resolves.toEqual([{ id: "r1" }]);
    expect(service.searchByRadius).toHaveBeenCalledWith(expect.objectContaining({
      center: CENTER, radiusKm: 2, limit: 20,
    }));
  });
});
