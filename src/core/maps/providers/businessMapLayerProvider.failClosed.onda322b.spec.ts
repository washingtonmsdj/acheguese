import { beforeEach, describe, expect, it, vi } from "vitest";

const db = vi.hoisted(() => ({
  payload: { data: [] as unknown, error: null as unknown },
  fromCalls: 0,
}));

vi.mock("@/integrations/supabase", () => ({
  supabase: {
    from: () => {
      db.fromCalls += 1;
      const chain: Record<string, unknown> = {};
      for (const m of ["select", "eq", "gte", "lte", "in", "order", "limit"]) {
        chain[m] = () => chain;
      }
      chain.then = (
        resolve: (v: unknown) => void,
        reject: (e: unknown) => void,
      ) => Promise.resolve(db.payload).then(resolve, reject);
      return chain;
    },
  },
}));

vi.mock("@/core/location", () => ({
  applyTerritoryFilter: (query: unknown) => query,
}));

vi.mock("@/core/business/services/BusinessUrlService", () => ({
  BusinessUrlService: {
    getPublicCanonicalUrl: ({ slug }: { slug: string }) =>
      `/ba/salvador/empresas/${slug}`,
  },
}));

vi.mock("@/core/maps/services/MapEntityProjectionService", () => ({
  mapEntityProjection: {
    projectEntities: (entities: unknown[]) => entities,
  },
}));

import { businessMapLayerProvider } from "./businessMapLayerProvider";
import type { BoundingBox } from "../types/core";

const BOUNDS: BoundingBox = [-38.6, -13.05, -38.55, -13.0];

function row(overrides: Record<string, unknown> = {}) {
  return {
    id: "biz-1",
    profile_id: "prof-1",
    business_name: "Loja",
    slug: "loja",
    latitude: -13.02,
    longitude: -38.58,
    rating: 4.5,
    is_premium: false,
    is_verified: true,
    category: "varejo",
    location_id: "loc-1",
    location: { geographic_path: "brasil/bahia/salvador" },
    status: "active",
    ...overrides,
  };
}

describe("businessMapLayerProvider fail-closed (onda 322B)", () => {
  beforeEach(() => {
    db.payload = { data: [], error: null };
    db.fromCalls = 0;
  });

  it("erro do banco propaga (erro ≠ território vazio)", async () => {
    db.payload = { data: null, error: { message: "boom", code: "57014" } };
    const fetcher = businessMapLayerProvider.createFetcher();
    await expect(fetcher(BOUNDS)).rejects.toMatchObject({ message: "boom" });
  });

  it("payload null sem erro é erro, não vazio", async () => {
    db.payload = { data: null, error: null };
    const fetcher = businessMapLayerProvider.createFetcher();
    await expect(fetcher(BOUNDS)).rejects.toThrow();
  });

  it("payload não-array é erro, não vazio", async () => {
    db.payload = { data: { id: "x" }, error: null };
    const fetcher = businessMapLayerProvider.createFetcher();
    await expect(fetcher(BOUNDS)).rejects.toThrow();
  });

  it.each([
    ["lat fora do WGS84", [-38.6, 91, -38.55, 999]],
    ["lng fora do WGS84", [-999, -13.05, 999, -13.0]],
    ["NaN", [Number.NaN, -13.05, -38.55, -13.0]],
    ["invertido", [-38.55, -13.0, -38.6, -13.05]],
    ["string", ["-38.6", -13.05, -38.55, -13.0]],
    ["curto", [-38.6, -13.05]],
    ["null", null],
  ])("bounds %s rejeita sem consultar o banco", async (_label, bounds) => {
    const fetcher = businessMapLayerProvider.createFetcher();
    await expect(fetcher(bounds as unknown as BoundingBox)).rejects.toThrow();
    expect(db.fromCalls).toBe(0);
  });

  it("coordenada de linha fora do WGS84 não vira marcador", async () => {
    db.payload = {
      data: [
        row(),
        row({
          id: "biz-2",
          profile_id: "prof-2",
          slug: "longe",
          latitude: 999,
        }),
        row({
          id: "biz-3",
          profile_id: "prof-3",
          slug: "nan",
          longitude: Number.NaN,
        }),
        row({
          id: "biz-4",
          profile_id: "prof-4",
          slug: "str",
          latitude: "-13.02",
        }),
      ],
      error: null,
    };
    const fetcher = businessMapLayerProvider.createFetcher();
    const { markers } = await fetcher(BOUNDS);
    expect(markers).toHaveLength(1);
    expect(markers[0]).toMatchObject({ id: "prof-1", latitude: -13.02 });
  });

  it("vazio provado continua vazio", async () => {
    const fetcher = businessMapLayerProvider.createFetcher();
    await expect(fetcher(BOUNDS)).resolves.toEqual({ markers: [], truncated: false });
  });

  it("scope none continua vazio sem consultar", async () => {
    const fetcher = businessMapLayerProvider.createFetcher({
      scope: "none",
    } as never);
    await expect(fetcher(BOUNDS)).resolves.toEqual({ markers: [], truncated: false });
    expect(db.fromCalls).toBe(0);
  });
});
