import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  rpc: vi.fn(),
  from: vi.fn(),
}));

vi.mock("@/integrations/supabase", () => ({
  supabase: { rpc: mocks.rpc, from: mocks.from },
  resolveSupabaseFunctionErrorMessage: vi.fn(async () => "erro"),
}));

import { BusinessRecommendationService } from "../BusinessRecommendationService";
import { NetworkService } from "../NetworkService";

const BUSINESS_ID = "123e4567-e89b-42d3-a456-426614174000";
const USER_ID = "123e4567-e89b-42d3-a456-426614174001";

function branchChain(result: unknown) {
  const chain: Record<string, unknown> = {};
  chain.select = vi.fn(() => chain);
  chain.eq = vi.fn(() => chain);
  chain.order = vi.fn(() => chain);
  // Query builder e thenable: ultimo order resolve o resultado.
  chain.then = (resolve: (value: unknown) => void) => resolve(result);
  return chain;
}

describe("onda286a: recomendacao/rede erro != vazio", () => {
  beforeEach(() => vi.resetAllMocks());

  it("recomendacao: false legitimo continua false", async () => {
    mocks.rpc.mockResolvedValueOnce({ data: false, error: null });
    await expect(
      BusinessRecommendationService.isRecommendedByUser(BUSINESS_ID, USER_ID),
    ).resolves.toBe(false);
  });

  it("recomendacao: erro RPC propaga, nao vira 'nao recomendado'", async () => {
    const failure = { code: "PGRST301", message: "backend unavailable" };
    mocks.rpc.mockResolvedValueOnce({ data: null, error: failure });
    await expect(
      BusinessRecommendationService.isRecommendedByUser(BUSINESS_ID, USER_ID),
    ).rejects.toBe(failure);
  });

  it("recomendacao: ID invalido rejeita sem chamar RPC", async () => {
    await expect(
      BusinessRecommendationService.isRecommendedByUser("nao-uuid", USER_ID),
    ).rejects.toThrow("IDs invalidos");
    expect(mocks.rpc).not.toHaveBeenCalled();
  });

  it("recomendacao: resposta nao-booleana rejeita (check e toggle)", async () => {
    mocks.rpc.mockResolvedValue({ data: null, error: null });
    await expect(
      BusinessRecommendationService.isRecommendedByUser(BUSINESS_ID, USER_ID),
    ).rejects.toThrow("Resposta invalida");
    await expect(
      BusinessRecommendationService.toggleRecommendation(BUSINESS_ID, USER_ID),
    ).rejects.toThrow("Resposta invalida");
  });

  it("rede: lista vazia legitima continua []", async () => {
    mocks.from.mockReturnValue(branchChain({ data: [], error: null }));
    await expect(NetworkService.getBrandBranches(BUSINESS_ID)).resolves.toEqual([]);
  });

  it("rede: erro PostgREST propaga, nao vira rede sem filiais", async () => {
    const failure = { code: "42501", message: "permission denied" };
    mocks.from.mockReturnValue(branchChain({ data: null, error: failure }));
    await expect(NetworkService.getBrandBranches(BUSINESS_ID)).rejects.toBe(failure);
  });

  it("rede: data null sem erro e resposta invalida, nao vazio", async () => {
    mocks.from.mockReturnValue(branchChain({ data: null, error: null }));
    await expect(NetworkService.getBrandBranches(BUSINESS_ID)).rejects.toThrow(
      "Resposta invalida",
    );
  });

  it("rede: hub vazio rejeita sem consultar", async () => {
    await expect(NetworkService.getBrandBranches("")).rejects.toThrow("obrigatorio");
    expect(mocks.from).not.toHaveBeenCalled();
  });

  it("rede: mapeia filial com matriz e localizacao", async () => {
    mocks.from.mockReturnValue(
      branchChain({
        data: [
          {
            id: "b1",
            profile_id: "p1",
            business_name: "Marca",
            unit_name: "Centro",
            slug: "marca-centro",
            location_id: "l1",
            is_headquarters: true,
            status: "active",
            location: { name: "Centro" },
          },
        ],
        error: null,
      }),
    );
    await expect(NetworkService.getBrandBranches(BUSINESS_ID)).resolves.toEqual([
      expect.objectContaining({
        id: "b1",
        location_name: "Centro",
        is_headquarters: true,
      }),
    ]);
  });
});
