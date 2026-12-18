import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * Education delega a resolucao territorial de `locations` ao owner
 * core/location (SSOT): nenhum acesso direto a tabela, territorio
 * ausente = null, erro de leitura lanca (erro != nao existe).
 */
const repo = { findByPath: vi.fn() };
const supabaseFrom = vi.fn();
const payloads: Array<{ data: unknown; error: unknown }> = [];

function builder() {
  const chain: Record<string, unknown> = {};
  for (const method of ["select", "eq", "in"]) {
    chain[method] = () => chain;
  }
  chain.maybeSingle = () =>
    Promise.resolve(payloads.shift() ?? { data: null, error: null });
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

import { getEducationProfileByTerritory } from "./education.queries";

const params = {
  state: "ba",
  city: "salvador",
  district: "pituba",
  slug: "escola-x",
};

beforeEach(() => {
  vi.clearAllMocks();
  payloads.length = 0;
  supabaseFrom.mockImplementation(() => builder());
});

describe("getEducationProfileByTerritory delega locations ao owner (SSOT)", () => {
  it("resolve o territorio via findByPath e nao le a tabela direto", async () => {
    repo.findByPath.mockResolvedValue({ id: "loc-1" });
    payloads.push(
      {
        data: {
          id: "biz-1",
          profile_id: "prof-1",
          business_name: "Escola X",
          slug: "escola-x",
          is_claimable: false,
        },
        error: null,
      },
      { data: { id: "edu-1", status: "published" }, error: null },
    );

    const result = await getEducationProfileByTerritory(params);

    expect(repo.findByPath).toHaveBeenCalledWith("/br/ba/salvador/pituba");
    expect(supabaseFrom).not.toHaveBeenCalledWith("locations");
    expect(supabaseFrom).toHaveBeenCalledWith("public_business_search");
    expect(result).toMatchObject({
      id: "edu-1",
      business_data_id: "biz-1",
      business_name: "Escola X",
    });
  });

  it("territorio ausente retorna null sem consultar business", async () => {
    repo.findByPath.mockResolvedValue(null);

    await expect(getEducationProfileByTerritory(params)).resolves.toBeNull();
    expect(supabaseFrom).not.toHaveBeenCalled();
  });

  it("erro de leitura do territorio lanca (erro != nao existe)", async () => {
    repo.findByPath.mockRejectedValue(new Error("57014"));

    await expect(getEducationProfileByTerritory(params)).rejects.toThrow("57014");
    expect(supabaseFrom).not.toHaveBeenCalledWith("locations");
  });
});
