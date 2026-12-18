import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => {
  const calls: Array<[string, ...unknown[]]> = [];
  let payload: { data: unknown; error: unknown } = { data: [], error: null };
  const query: Record<string, unknown> = {};
  for (const method of ["select", "eq", "in", "or", "gte", "lte", "order", "limit", "range"]) {
    query[method] = (...args: unknown[]) => {
      calls.push([method, ...args]);
      return query;
    };
  }
  query.then = (
    resolve: (value: { data: unknown; error: unknown }) => unknown,
  ) => Promise.resolve(payload).then(resolve);
  return {
    calls,
    setPayload: (next: { data: unknown; error: unknown }) => {
      payload = next;
    },
    from: vi.fn(() => query),
    getDescendantIds: vi.fn(),
    resolveLocationDescendants: vi.fn(),
    getLocationById: vi.fn(),
  };
});

vi.mock("@/integrations/supabase", () => ({
  supabase: { from: mocks.from },
}));
vi.mock("@/shared/utils/logger", () => ({
  logger: { error: vi.fn(), warn: vi.fn(), info: vi.fn(), debug: vi.fn() },
}));
vi.mock("@/shared/utils/errorTracking", () => ({ trackError: vi.fn() }));
vi.mock("@/core/location", () => ({
  LocationHierarchyReadService: { getDescendantIds: mocks.getDescendantIds },
  applyTerritoryFilter: (q: { eq: (c: string, v: unknown) => unknown }, f: { location_id: string }) =>
    q.eq("location_id", f.location_id),
}));
vi.mock("@/core/location/services/LocationService", () => ({
  LocationService: class {
    getLocationById = mocks.getLocationById;
  },
}));
vi.mock("@/core/location/repositories/createLocationRepository", () => ({
  createLocationRepository: () => ({}),
}));
vi.mock("@/core/location/utils/resolveLocationDescendants", () => ({
  resolveLocationDescendants: mocks.resolveLocationDescendants,
}));
vi.mock("../classifieds.read-model", () => ({
  CLASSIFIED_READ_SELECT: "*",
  mapClassifiedReadModel: (row: unknown) => row,
}));

import { getAllClassifieds } from "../classifieds.queries";
import { getClassifiedsByBounds } from "../classifieds.map-queries";

const BOUNDS = [-40, -13, -38, -12] as const;
const FILTER = { scope: "location", location_id: "loc-1" } as const;

describe("classificados território fail-closed (onda 294B)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.calls.length = 0;
    mocks.setPayload({ data: [], error: null });
    mocks.getDescendantIds.mockResolvedValue(["loc-1", "loc-2"]);
    mocks.resolveLocationDescendants.mockResolvedValue({
      scope: "group",
      location_ids: ["loc-1", "loc-2"],
    });
    mocks.getLocationById.mockResolvedValue({
      location: { type: "city", parent_id: null },
    });
  });

  it("listagem: falha de expansão propaga, sem degradar p/ exact match", async () => {
    mocks.getDescendantIds.mockRejectedValue(new Error("rpc down"));
    await expect(getAllClassifieds(FILTER)).rejects.toThrow("rpc down");
    // Nenhuma query executada com filtro estreitado: sem eq location_id.
    expect(
      mocks.calls.some(([m, col]) => m === "eq" && col === "location_id"),
    ).toBe(false);
  });

  it("listagem: falha ao resolver cidade-pai propaga (não some reach=city)", async () => {
    mocks.getLocationById.mockRejectedValue(new Error("location read down"));
    await expect(getAllClassifieds(FILTER)).rejects.toThrow("location read down");
  });

  it("listagem: payload null sem erro é erro, não lista vazia", async () => {
    mocks.setPayload({ data: null, error: null });
    await expect(getAllClassifieds(FILTER)).rejects.toThrow(/resposta inválida/i);
  });

  it("listagem: expansão genuína aplica grupo e [] genuíno passa", async () => {
    await expect(getAllClassifieds(FILTER)).resolves.toEqual([]);
    expect(mocks.calls).toContainEqual(["in", "location_id", ["loc-1", "loc-2"]]);
  });

  it("mapa: falha ao resolver cidade-pai propaga, sem null silencioso", async () => {
    mocks.getLocationById.mockRejectedValue(new Error("location read down"));
    await expect(
      getClassifiedsByBounds(BOUNDS, { territoryFilter: FILTER }),
    ).rejects.toThrow("location read down");
  });

  it("mapa: payload null sem erro é erro, não mapa vazio", async () => {
    mocks.setPayload({ data: null, error: null });
    await expect(
      getClassifiedsByBounds(BOUNDS, { territoryFilter: FILTER }),
    ).rejects.toThrow(/resposta inválida/i);
  });

  it("mapa: distrito herda reach=city da cidade-pai", async () => {
    mocks.getLocationById.mockResolvedValue({
      location: { type: "district", parent_id: "city-1" },
    });
    await expect(
      getClassifiedsByBounds(BOUNDS, { territoryFilter: FILTER }),
    ).resolves.toEqual([]);
    expect(
      mocks.calls.some(
        ([m, arg]) =>
          m === "or" &&
          typeof arg === "string" &&
          arg.includes("location_id.eq.city-1,reach.eq.city"),
      ),
    ).toBe(true);
  });

  it("listagem: distrito sem descendentes ainda herda reach=city", async () => {
    mocks.getDescendantIds.mockResolvedValue([]);
    mocks.getLocationById.mockResolvedValue({
      location: { type: "district", parent_id: "city-1" },
    });
    await expect(getAllClassifieds(FILTER)).resolves.toEqual([]);
    expect(
      mocks.calls.some(
        ([m, arg]) =>
          m === "or" &&
          typeof arg === "string" &&
          arg.includes("location_id.in.(loc-1)") &&
          arg.includes("location_id.eq.city-1,reach.eq.city"),
      ),
    ).toBe(true);
  });

  it("mapa: distrito sem descendentes ainda herda reach=city", async () => {
    mocks.resolveLocationDescendants.mockResolvedValue(FILTER);
    mocks.getLocationById.mockResolvedValue({
      location: { type: "district", parent_id: "city-1" },
    });
    await expect(
      getClassifiedsByBounds(BOUNDS, { territoryFilter: FILTER }),
    ).resolves.toEqual([]);
    expect(
      mocks.calls.some(
        ([m, arg]) =>
          m === "or" &&
          typeof arg === "string" &&
          arg.includes("location_id.eq.loc-1") &&
          arg.includes("location_id.eq.city-1,reach.eq.city"),
      ),
    ).toBe(true);
  });

});
