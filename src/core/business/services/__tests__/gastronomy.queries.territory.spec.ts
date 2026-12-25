import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * Gastronomy delega a resolucao territorial de `locations` ao owner
 * core/location (SSOT): nenhum acesso direto a tabela, territorio
 * ausente/divergente = null, erro de leitura lanca (erro != nao existe).
 */
const repo = { findByPath: vi.fn() };
const supabaseFrom = vi.fn();
const payloads: Array<{ data: unknown; error: unknown }> = [];
const eqCalls: Array<[string, unknown]> = [];

function builder() {
  const chain: Record<string, unknown> = {};
  for (const method of ["select", "in", "order"]) {
    chain[method] = () => chain;
  }
  chain.eq = (column: string, value: unknown) => {
    eqCalls.push([column, value]);
    return chain;
  };
  chain.maybeSingle = () =>
    Promise.resolve(payloads.shift() ?? { data: null, error: null });
  // Leitura exaustiva de business_hours (fetchAllRowsInChunks): pagina
  // com order+range; sem linhas = horario nao informado.
  chain.range = () => Promise.resolve({ data: [], error: null });
  return chain;
}

vi.mock("@/core/location/repositories/createLocationRepository", () => ({
  createLocationRepository: () => repo,
}));
vi.mock("@/integrations/supabase", () => ({
  supabase: { from: (...args: unknown[]) => supabaseFrom(...args) },
}));
vi.mock("@/shared/utils/logger", () => ({
  logger: { error: vi.fn(), warn: vi.fn(), info: vi.fn() },
}));
vi.mock("../BusinessService", () => ({
  BusinessService: {
    toBusinessReadModel: (record: Record<string, unknown>) => ({ ...record }),
    getBusinessDataIdByProfileId: vi.fn().mockResolvedValue(null),
  },
}));
vi.mock("@/core/profiles/services/ProfileService", () => ({
  profileService: {
    getProfilesByIds: vi.fn().mockResolvedValue([{ id: "prof-1" }]),
  },
}));

import { getGastronomyBusinessByTerritorySlug } from "../gastronomy.queries";

const params = {
  state: "ba",
  city: "salvador",
  district: "pituba",
  slug: "restaurante-x",
};
const businessId = "00000000-0000-4000-8000-000000000001";

beforeEach(() => {
  vi.clearAllMocks();
  payloads.length = 0;
  eqCalls.length = 0;
  supabaseFrom.mockImplementation(() => builder());
});

describe("getGastronomyBusinessByTerritorySlug delega locations ao owner (SSOT)", () => {
  it("resolve o territorio via findByPath e nao le a tabela direto", async () => {
    repo.findByPath.mockResolvedValue({
      id: "loc-1",
      geographic_path: "/br/ba/salvador/pituba",
    });
    payloads.push(
      {
        data: {
          id: businessId,
          profile_id: "prof-1",
          business_name: "Restaurante X",
          slug: "restaurante-x",
          location_id: "loc-1",
        },
        error: null,
      },
      { data: { id: "gastro-1", business_id: businessId }, error: null },
    );

    const result = await getGastronomyBusinessByTerritorySlug(params);

    expect(repo.findByPath).toHaveBeenCalledWith("/br/ba/salvador/pituba");
    expect(supabaseFrom).not.toHaveBeenCalledWith("locations");
    expect(supabaseFrom).toHaveBeenCalledWith("business_data");
    expect(eqCalls).toContainEqual(["location_id", "loc-1"]);
    expect(eqCalls).toContainEqual(["slug", "restaurante-x"]);
    expect(result).toMatchObject({
      business_data_id: businessId,
      gastronomy_profile: { id: "gastro-1" },
    });
  });

  it("territorio ausente retorna null sem consultar business", async () => {
    repo.findByPath.mockResolvedValue(null);

    await expect(getGastronomyBusinessByTerritorySlug(params)).resolves.toBeNull();
    expect(supabaseFrom).not.toHaveBeenCalled();
  });

  it("territorio divergente do path retorna null (fail-closed)", async () => {
    repo.findByPath.mockResolvedValue({
      id: "loc-outro",
      geographic_path: "/br/ba/salvador/barra",
    });

    await expect(getGastronomyBusinessByTerritorySlug(params)).resolves.toBeNull();
    expect(supabaseFrom).not.toHaveBeenCalled();
  });

  it("erro de leitura do territorio lanca (erro != nao existe)", async () => {
    repo.findByPath.mockRejectedValue(new Error("57014"));

    await expect(getGastronomyBusinessByTerritorySlug(params)).rejects.toThrow("57014");
    expect(supabaseFrom).not.toHaveBeenCalledWith("locations");
  });

  it("params invalidos retornam null sem resolver territorio", async () => {
    await expect(
      getGastronomyBusinessByTerritorySlug({ ...params, district: "" }),
    ).resolves.toBeNull();
    expect(repo.findByPath).not.toHaveBeenCalled();
    expect(supabaseFrom).not.toHaveBeenCalled();
  });
});
