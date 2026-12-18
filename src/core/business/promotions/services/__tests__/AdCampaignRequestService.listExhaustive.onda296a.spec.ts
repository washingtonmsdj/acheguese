import { beforeEach, describe, expect, it, vi } from "vitest";

type PageResult = {
  data: Array<Record<string, unknown>> | null;
  error: { message: string } | null;
};

const mocks = vi.hoisted(() => {
  const state: {
    handler: (from: number, to: number) => Promise<PageResult>;
    ranges: Array<[number, number]>;
    orders: Array<[string, { ascending: boolean }]>;
    eqs: Array<[string, string]>;
    fromCalls: string[];
  } = {
    handler: async () => ({ data: [], error: null }),
    ranges: [],
    orders: [],
    eqs: [],
    fromCalls: [],
  };

  const builder = {
    select: () => builder,
    eq: (column: string, value: string) => {
      state.eqs.push([column, value]);
      return builder;
    },
    order: (column: string, options: { ascending: boolean }) => {
      state.orders.push([column, options]);
      return builder;
    },
    range: (from: number, to: number) => {
      state.ranges.push([from, to]);
      return state.handler(from, to);
    },
    // Consulta sem .range(): o PostgREST corta no teto de 1000 linhas
    // sem erro — e assim que a base se comporta (vermelho esperado).
    then: (
      resolve: (value: PageResult) => unknown,
      reject?: (reason: unknown) => unknown,
    ) => state.handler(0, 999).then(resolve, reject),
  };

  return { state, builder };
});

vi.mock("@/integrations/supabase", () => ({
  supabase: {
    from: (table: string) => {
      mocks.state.fromCalls.push(table);
      return mocks.builder;
    },
    rpc: vi.fn(),
  },
}));

import { AdCampaignRequestService } from "../AdCampaignRequestService";

function rows(count: number) {
  return Array.from({ length: count }, (_, index) => ({
    id: `campaign-${String(index).padStart(4, "0")}`,
  }));
}

describe("listBusinessCampaigns — leitura exaustiva (onda 296A)", () => {
  beforeEach(() => {
    mocks.state.ranges = [];
    mocks.state.orders = [];
    mocks.state.eqs = [];
    mocks.state.fromCalls = [];
    mocks.state.handler = async () => ({ data: [], error: null });
  });

  it("entrega o conjunto inteiro alem do teto PostgREST, em faixas com ordem total", async () => {
    const all = rows(1001);
    mocks.state.handler = async (from, to) => ({
      data: all.slice(from, to + 1),
      error: null,
    });

    const result = await AdCampaignRequestService.listBusinessCampaigns("business-1");

    expect(result).toHaveLength(1001);
    expect(result[1000]?.id).toBe("campaign-1000");
    expect(mocks.state.ranges).toEqual([
      [0, 499],
      [500, 999],
      [1000, 1499],
    ]);
    expect(mocks.state.orders).toContainEqual(["created_at", { ascending: false }]);
    expect(mocks.state.orders).toContainEqual(["id", { ascending: false }]);
    expect(mocks.state.eqs).toContainEqual(["owner_business_id", "business-1"]);
  });

  it("erro numa faixa posterior propaga — nunca parcial como completo", async () => {
    const all = rows(600);
    mocks.state.handler = async (from, to) =>
      from === 0
        ? { data: all.slice(from, to + 1), error: null }
        : { data: null, error: { message: "falha na segunda faixa" } };

    await expect(
      AdCampaignRequestService.listBusinessCampaigns("business-1"),
    ).rejects.toThrow("falha na segunda faixa");
  });

  it("data null sem erro e desconhecido, nao lista vazia", async () => {
    mocks.state.handler = async () => ({ data: null, error: null });

    await expect(
      AdCampaignRequestService.listBusinessCampaigns("business-1"),
    ).rejects.toThrow();
  });

  it("empresa vazia e erro de chamada, nao lista vazia sem consultar", async () => {
    await expect(AdCampaignRequestService.listBusinessCampaigns("  ")).rejects.toThrow();
    expect(mocks.state.fromCalls).toEqual([]);
  });

  it("vazio genuino continua []", async () => {
    await expect(
      AdCampaignRequestService.listBusinessCampaigns("business-1"),
    ).resolves.toEqual([]);
  });
});
