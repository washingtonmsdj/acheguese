/**
 * Onda 298A — admin-painel: destaques territoriais (AdminHighlights).
 *
 * Erro na leitura administrativa completa (broker admin-highlights-rpc)
 * virava [] em duas camadas (repositório + serviço): a página afirmava
 * "Nenhum destaque para este território. Criar o primeiro" sem ter lido
 * nada. Erro ≠ vazio: a leitura admin propaga; [] só com leitura
 * confirmada. A leitura pública (landing) segue degradando para [].
 */
import { beforeEach, describe, expect, it, vi } from "vitest";

const invokeSupabaseBroker = vi.fn();
const supabaseFrom = vi.fn();

vi.mock("@/core/infrastructure/edge-functions/edgeFunctionBroker", () => ({
  invokeSupabaseBroker: (...args: unknown[]) => invokeSupabaseBroker(...args),
  invokeNullableSupabaseBroker: vi.fn(),
}));

vi.mock("@/integrations/supabase", () => ({
  supabase: { from: (...args: unknown[]) => supabaseFrom(...args) },
}));

vi.mock("@/shared/utils/logger", () => ({
  logger: { warn: vi.fn(), error: vi.fn(), info: vi.fn(), debug: vi.fn() },
}));

import { TerritorialHighlightRepositorySupabase } from "../TerritorialHighlightRepositorySupabase";
import { TerritorialHighlightService } from "../TerritorialHighlightService";

const ADMIN_QUERY = {
  territory_type: "location" as const,
  territory_ref_id: "loc-1",
  only_valid: false,
};

function publicChain(result: { data: unknown; error: unknown }) {
  const chain: Record<string, unknown> = {};
  for (const method of ["select", "eq", "or", "order", "range"]) {
    chain[method] = vi.fn(() => chain);
  }
  chain.then = (resolve: (value: unknown) => void) => resolve(result);
  return chain;
}

describe("destaques territoriais — leitura admin honesta (onda 298A)", () => {
  beforeEach(() => {
    invokeSupabaseBroker.mockReset();
    supabaseFrom.mockReset();
  });

  it("repositório: erro do broker na listagem admin propaga, nunca vira []", async () => {
    invokeSupabaseBroker.mockRejectedValue(new Error("broker fora do ar"));
    const repo = new TerritorialHighlightRepositorySupabase();
    await expect(repo.listForTerritory(ADMIN_QUERY)).rejects.toThrow(
      "broker fora do ar",
    );
  });

  it("repositório: listagem admin vazia confirmada continua []", async () => {
    invokeSupabaseBroker.mockResolvedValue([]);
    const repo = new TerritorialHighlightRepositorySupabase();
    await expect(repo.listForTerritory(ADMIN_QUERY)).resolves.toEqual([]);
    expect(invokeSupabaseBroker).toHaveBeenCalledWith(
      expect.objectContaining({ action: "listAll" }),
    );
  });

  it("serviço: listAllForTerritory propaga o erro (sem catch para [])", async () => {
    invokeSupabaseBroker.mockRejectedValue(new Error("sem permissão"));
    const service = new TerritorialHighlightService();
    await expect(
      service.listAllForTerritory({
        territory_type: "location",
        territory_ref_id: "loc-1",
      }),
    ).rejects.toThrow("sem permissão");
  });

  it("serviço: listAllForTerritory devolve os destaques lidos", async () => {
    const rows = [
      {
        id: "h1",
        territory_type: "group",
        territory_ref_id: "grp-1",
        highlight_type: "event",
        entity_id: null,
        title: "Feira",
        subtitle: null,
        image_url: null,
        cta_label: null,
        cta_url: null,
        position: 0,
        status: "active",
        starts_at: null,
        ends_at: null,
        created_at: "2026-12-18T00:00:00.000Z",
        updated_at: "2026-12-18T00:00:00.000Z",
      },
    ];
    invokeSupabaseBroker.mockResolvedValue(rows);
    const service = new TerritorialHighlightService();
    await expect(
      service.listAllForTerritory({
        territory_type: "group",
        territory_ref_id: "grp-1",
      }),
    ).resolves.toEqual(rows);
  });

  it("leitura pública também propaga erro, nunca degrada para [] (onda 344B)", async () => {
    supabaseFrom.mockReturnValue(
      publicChain({ data: null, error: { message: "rls" } }),
    );
    const repo = new TerritorialHighlightRepositorySupabase();
    await expect(
      repo.listForTerritory({
        territory_type: "location",
        territory_ref_id: "loc-1",
      }),
    ).rejects.toThrow(/Não foi possível carregar os destaques/);
    expect(invokeSupabaseBroker).not.toHaveBeenCalled();
  });
});
