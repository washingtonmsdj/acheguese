import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * Expansao territorial do feed delega `locations` ao owner core/location
 * (SSOT): findByIds + findActiveChildren paginado, sem leitura direta da
 * tabela; erro de leitura lanca (erro != feed vazio/parcial).
 */
const { repo, supabaseFrom, warn, calls } = vi.hoisted(() => ({
  repo: { findByIds: vi.fn(), findActiveChildren: vi.fn() },
  supabaseFrom: vi.fn(),
  warn: vi.fn(),
  calls: [] as Array<[string, ...unknown[]]>,
}));

function builder() {
  const chain: Record<string, unknown> = {};
  for (const method of ["select", "in", "eq", "not", "order", "limit", "or", "lt"]) {
    chain[method] = (...args: unknown[]) => {
      calls.push([method, ...args]);
      return chain;
    };
  }
  chain.then = (
    onfulfilled: (value: { data: unknown; error: unknown }) => unknown,
  ) => Promise.resolve({ data: [], error: null }).then(onfulfilled);
  return chain;
}

vi.mock("@/core/location/repositories/createLocationRepository", () => ({
  createLocationRepository: () => repo,
}));
vi.mock("@/integrations/supabase", () => ({
  supabase: { from: (...args: unknown[]) => supabaseFrom(...args) },
}));
vi.mock("@/core/profiles/services/ProfileService", () => ({
  profileService: { getActiveProfile: async () => null },
}));

vi.mock("@/shared/utils/logger", () => ({
  logger: { error: vi.fn(), warn: (...a: unknown[]) => warn(...a), info: vi.fn() },
}));
vi.mock("@/shared/utils/errorTracking", () => ({ trackError: vi.fn() }));

import { getFeed } from "../posts.feed.queries";

const loc = (id: string, type: string, parent_id: string | null = null, status = "active") => ({
  id,
  type,
  parent_id,
  status,
});

beforeEach(() => {
  vi.clearAllMocks();
  calls.length = 0;
  supabaseFrom.mockImplementation(() => builder());
});

describe("getFeed delega locations ao owner (SSOT)", () => {
  it("expande cidade p/ distritos e distrito p/ pai, sem ler a tabela direto, inativo fora", async () => {
    repo.findByIds.mockResolvedValue([
      loc("cidade", "city"),
      loc("bairro-sul", "district", "cidade-2"),
      loc("inativo", "city", null, "inactive"),
    ]);
    repo.findActiveChildren.mockResolvedValue([
      loc("bairro-a", "district", "cidade"),
      loc("bairro-b", "district", "cidade"),
    ]);

    const result = await getFeed({ location_ids: ["cidade", "bairro-sul", "inativo", "sumiu"] });

    expect(result.posts).toEqual([]);
    expect(supabaseFrom).toHaveBeenCalledWith("posts");
    expect(supabaseFrom).not.toHaveBeenCalledWith("locations");
    expect(repo.findActiveChildren).toHaveBeenCalledWith("cidade", "district");
    const inCall = calls.find(([m, col]) => m === "in" && col === "location_id");
    expect(new Set(inCall?.[2] as string[])).toEqual(
      new Set(["cidade", "bairro-a", "bairro-b", "bairro-sul", "cidade-2"]),
    );
  });

  it("city_filter inclui distritos ativos via owner", async () => {
    repo.findActiveChildren.mockResolvedValue([loc("bairro-a", "district", "cidade")]);

    await getFeed({ location_id: "cidade", city_filter: true });

    expect(repo.findByIds).not.toHaveBeenCalled();
    const inCall = calls.find(([m, col]) => m === "in" && col === "location_id");
    expect(inCall?.[2]).toEqual(["cidade", "bairro-a"]);
  });

  it("erro ao resolver ids lanca, nao vira feed vazio", async () => {
    repo.findByIds.mockRejectedValue(new Error("57014"));
    await expect(getFeed({ location_ids: ["cidade"] })).rejects.toThrow();
    expect(supabaseFrom).not.toHaveBeenCalled();
  });

  it("erro ao expandir distritos lanca, nao vira feed parcial", async () => {
    repo.findByIds.mockResolvedValue([loc("cidade", "city")]);
    repo.findActiveChildren.mockRejectedValue(new Error("57014"));
    await expect(getFeed({ location_ids: ["cidade"] })).rejects.toThrow();
    expect(supabaseFrom).not.toHaveBeenCalled();
  });

  it("erro no city_filter lanca (antes nem era lido)", async () => {
    repo.findActiveChildren.mockRejectedValue(new Error("57014"));
    await expect(getFeed({ location_id: "cidade", city_filter: true })).rejects.toThrow();
  });

  it("territorio inexistente e vazio real, sem consultar posts", async () => {
    repo.findByIds.mockResolvedValue([]);
    await expect(getFeed({ location_ids: ["sumiu"] })).resolves.toEqual({
      posts: [],
      hasMore: false,
    });
    expect(supabaseFrom).not.toHaveBeenCalled();
  });

  it("teto de 100 ids nao trunca em silencio: registra warn", async () => {
    const ids = Array.from({ length: 101 }, (_, i) => `loc-${i}`);
    repo.findByIds.mockResolvedValue([]);
    await getFeed({ location_ids: ids });
    expect(repo.findByIds).toHaveBeenCalledWith(ids.slice(0, 100));
    expect(warn).toHaveBeenCalledWith(
      "[posts.queries] Feed location ids truncated:",
      { requested: 101, kept: 100 },
    );
  });
});
