import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  rpc: vi.fn(),
  from: vi.fn(),
}));

vi.mock("@/integrations/supabase", () => ({
  supabase: { rpc: mocks.rpc, from: mocks.from },
}));
vi.mock("@/core/location", () => ({
  applyTerritoryFilter: vi.fn((query: unknown) => query),
}));
vi.mock("@/shared/utils/logger", () => ({
  logger: { warn: vi.fn(), error: vi.fn() },
}));

import { BusinessRecommendationService } from "../BusinessRecommendationService";
import { businessMapQueryService } from "../BusinessMapQueryService";

const BUSINESS_ID = "00000000-0000-4000-8000-000000000001";
const USER_ID = "00000000-0000-4000-8000-000000000002";
const BOUNDS = [-46.7, -23.6, -46.6, -23.5] as const;

function mapQuery(result: { data: unknown; error: Error | null }) {
  const query: Record<string, unknown> = {
    then: (
      resolve: (value: typeof result) => unknown,
      reject?: (error: unknown) => unknown,
    ) => Promise.resolve(result).then(resolve, reject),
  };
  for (const key of ["select", "eq", "in", "gte", "lte", "order", "limit"]) {
    query[key] = vi.fn(() => query);
  }
  return query;
}

describe("erro != vazio/falso nas leituras publicas restantes (onda 24)", () => {
  beforeEach(() => vi.clearAllMocks());

  it("recomendacao: erro RPC e transporte rejeitam; false genuino preservado", async () => {
    const rpcError = new Error("postgrest 57014");
    mocks.rpc.mockResolvedValue({ data: null, error: rpcError });
    await expect(
      BusinessRecommendationService.isRecommendedByUser(BUSINESS_ID, USER_ID),
    ).rejects.toBe(rpcError);

    const transportError = new Error("network down");
    mocks.rpc.mockRejectedValue(transportError);
    await expect(
      BusinessRecommendationService.isRecommendedByUser(BUSINESS_ID, USER_ID),
    ).rejects.toBe(transportError);

    mocks.rpc.mockResolvedValue({ data: false, error: null });
    await expect(
      BusinessRecommendationService.isRecommendedByUser(BUSINESS_ID, USER_ID),
    ).resolves.toBe(false);

    mocks.rpc.mockResolvedValue({ data: true, error: null });
    await expect(
      BusinessRecommendationService.isRecommendedByUser(BUSINESS_ID, USER_ID),
    ).resolves.toBe(true);
  });

  it("recomendacao: ID invalido segue false sem consultar", async () => {
    await expect(
      BusinessRecommendationService.isRecommendedByUser("x", USER_ID),
    ).resolves.toBe(false);
    expect(mocks.rpc).not.toHaveBeenCalled();
  });

  it("mapa por bounds: erro de query rejeita; vazio genuino segue []", async () => {
    const queryError = new Error("postgrest 57014");
    mocks.from.mockReturnValue(mapQuery({ data: null, error: queryError }));
    await expect(
      businessMapQueryService.getBusinessesByBounds(BOUNDS),
    ).rejects.toBe(queryError);

    mocks.from.mockReturnValue(mapQuery({ data: [], error: null }));
    await expect(
      businessMapQueryService.getBusinessesByBounds(BOUNDS),
    ).resolves.toEqual({ businesses: [], truncated: false });
  });

  it("mapa por bounds: bounds invalidos rejeitam em vez de mapa vazio", async () => {
    await expect(
      businessMapQueryService.getBusinessesByBounds([-46.6, -23.6, -46.7, -23.5]),
    ).rejects.toThrow(/inverted bounds/);
    expect(mocks.from).not.toHaveBeenCalled();
  });

  it("mapa por bounds: scope none segue [] sem consultar", async () => {
    await expect(
      businessMapQueryService.getBusinessesByBounds(BOUNDS, {
        territoryFilter: { scope: "none" } as never,
      }),
    ).resolves.toEqual({ businesses: [], truncated: false });
    expect(mocks.from).not.toHaveBeenCalled();
  });
});
