import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * Landing delega leitura de `locations` ao owner core/location (SSOT):
 * nenhum from('locations') direto, erro de leitura lanca (erro != vazio/null/zero).
 */
const repo = {
  findByPath: vi.fn(),
  findActiveByTypes: vi.fn(),
  findByIds: vi.fn(),
  findActiveChildren: vi.fn(),
  countActiveByType: vi.fn(),
  countActiveChildrenByParent: vi.fn(),
};
const supabaseFrom = vi.fn();

vi.mock("@/core/location/repositories/createLocationRepository", () => ({
  createLocationRepository: () => repo,
}));
vi.mock("@/integrations/supabase", () => ({
  supabase: { from: (...args: unknown[]) => supabaseFrom(...args) },
}));
vi.mock("@/shared/utils/logger", () => ({
  logger: { error: vi.fn(), warn: vi.fn(), info: vi.fn() },
}));
vi.mock("@/core/business/services/BusinessService", () => ({
  BusinessService: {
    getTotalBusinessesCount: vi.fn(async () => 10),
    getBusinesses: vi.fn(async () => []),
  },
}));
vi.mock("@/core/authorization/services/RoleService", () => ({
  RoleService: { isAdmin: vi.fn(async () => false) },
}));

import {
  getActiveCities,
  getActiveCitiesByState,
  getActiveStates,
  getCountryData,
  getPlatformStats,
  getStateData,
} from "./landing.queries";
import { LocationType, LocationStatus, type Location } from "@/core/location/types";

function location(partial: Partial<Location>): Location {
  return {
    id: "id-1",
    parent_id: null,
    type: LocationType.CITY,
    slug: "slug",
    name: "Nome",
    full_name: "Nome",
    geographic_path: "/br/ba/nome",
    status: LocationStatus.ACTIVE,
    metadata: {},
    created_at: "2026-01-01",
    updated_at: "2026-01-01",
    ...partial,
  };
}

function countBuilder(count: number) {
  const chain: Record<string, unknown> = {};
  for (const method of ["select", "eq"]) {
    chain[method] = () => chain;
  }
  chain.then = (resolve: (value: unknown) => unknown) =>
    Promise.resolve({ data: null, error: null, count }).then(resolve);
  return chain;
}

beforeEach(() => {
  vi.clearAllMocks();
  supabaseFrom.mockImplementation(() => countBuilder(7));
});

describe("landing.queries delega locations ao owner (SSOT)", () => {
  it("getActiveCities usa findActiveByTypes+findByIds, ordena por nome e nao le a tabela direto", async () => {
    repo.findActiveByTypes.mockResolvedValue([
      location({ id: "c2", name: "Vitória da Conquista", parent_id: "ba" }),
      location({ id: "c1", name: "Salvador", parent_id: "ba" }),
      location({
        id: "c3",
        name: "Oculta",
        parent_id: "ba",
        metadata: { is_landing_enabled: false },
      }),
    ]);
    repo.findByIds.mockResolvedValue([
      location({ id: "ba", name: "Bahia", type: LocationType.STATE }),
    ]);

    const cities = await getActiveCities();

    expect(repo.findActiveByTypes).toHaveBeenCalledWith([LocationType.CITY]);
    expect(repo.findByIds).toHaveBeenCalledWith(["ba"]);
    expect(cities.map((c) => c.name)).toEqual(["Salvador", "Vitória da Conquista"]);
    expect(cities[0].parent_name).toBe("Bahia");
    expect(supabaseFrom).not.toHaveBeenCalledWith("locations");
  });

  it("getActiveStates filtra prefixo do pais e conta cidades pelo owner", async () => {
    repo.findActiveByTypes.mockResolvedValue([
      location({ id: "ba", name: "Bahia", type: LocationType.STATE, geographic_path: "/br/ba" }),
      location({ id: "xx", name: "Fora", type: LocationType.STATE, geographic_path: "/ar/xx" }),
    ]);
    repo.countActiveChildrenByParent.mockResolvedValue(new Map([["ba", 417]]));

    const states = await getActiveStates("br");

    expect(states).toHaveLength(1);
    expect(states[0].city_count).toBe(417);
    expect(repo.countActiveChildrenByParent).toHaveBeenCalledWith(["ba"], LocationType.CITY);
    expect(supabaseFrom).not.toHaveBeenCalledWith("locations");
  });

  it("getStateData: ausente/tipo errado = null, erro de leitura lanca (erro != nao existe)", async () => {
    repo.findByPath.mockResolvedValueOnce(null);
    await expect(getStateData("br", "zz")).resolves.toBeNull();

    repo.findByPath.mockResolvedValueOnce(location({ type: LocationType.CITY }));
    await expect(getStateData("br", "salvador")).resolves.toBeNull();

    repo.findByPath.mockRejectedValueOnce(new Error("57014"));
    await expect(getStateData("br", "ba")).rejects.toThrow("57014");
  });

  it("getCountryData delega findByPath e exige tipo country", async () => {
    repo.findByPath.mockResolvedValue(
      location({ id: "br", name: "Brasil", type: LocationType.COUNTRY, geographic_path: "/br" }),
    );
    await expect(getCountryData("br")).resolves.toMatchObject({ name: "Brasil", type: "country" });
    expect(repo.findByPath).toHaveBeenCalledWith("/br");
    expect(supabaseFrom).not.toHaveBeenCalledWith("locations");
  });

  it("getActiveCitiesByState: erro lanca, nao vira []", async () => {
    repo.findActiveChildren.mockRejectedValue(new Error("PGRST000"));
    await expect(getActiveCitiesByState("ba")).rejects.toThrow("PGRST000");
    expect(repo.findActiveChildren).toHaveBeenCalledWith("ba", LocationType.CITY);
  });

  it("getPlatformStats conta pelo owner; erro lanca, nao vira zeros", async () => {
    repo.countActiveByType.mockResolvedValueOnce(5570).mockResolvedValueOnce(10000);
    await expect(getPlatformStats()).resolves.toEqual({
      cities: 5570,
      districts: 10000,
      businesses: 10,
      services: 7,
    });
    expect(supabaseFrom).not.toHaveBeenCalledWith("locations");

    repo.countActiveByType.mockRejectedValue(new Error("544"));
    await expect(getPlatformStats()).rejects.toThrow("544");
  });
});
