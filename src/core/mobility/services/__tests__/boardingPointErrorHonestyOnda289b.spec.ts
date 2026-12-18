import { beforeEach, describe, expect, it, vi } from "vitest";
import { supabase } from "@/integrations/supabase";
import { BoardingPointService } from "../BoardingPointService";

// Onda289b: BoardingPointService.listRecentFrequentPoints engolia qualquer
// falha da leitura e retornava [] — o BoardingPointsPanel ja tem estado de
// erro (isError + "Tentar novamente"), mas ele nunca acendia: erro de rede/
// RLS virava "Nenhum ponto nesta categoria". Erro != vazio: a falha propaga,
// payload nao-lista sem erro tambem falha, e so a lista vazia legitima
// continua vazia.

vi.mock("@/integrations/supabase", () => ({
  supabase: { from: vi.fn() },
}));

const mockedFrom = vi.mocked(supabase.from);

function mockQueryResult(result: { data: unknown; error: unknown }) {
  const builder = {
    select: vi.fn(() => builder),
    not: vi.fn(() => builder),
    order: vi.fn(() => builder),
    limit: vi.fn(() => Promise.resolve(result)),
  };
  mockedFrom.mockReturnValue(builder as never);
  return builder;
}

const row = (id: string, name: string) => ({
  pickup_location_id: id,
  pickup_location: { id, name, full_name: `${name}, Rua A, 100`, type: "mercado" },
});

describe("BoardingPointService erro != vazio (onda289b)", () => {
  beforeEach(() => {
    mockedFrom.mockReset();
  });

  it("erro da leitura propaga, nunca vira lista vazia", async () => {
    const failure = new Error("permission denied for table ride_requests");
    mockQueryResult({ data: null, error: failure });

    await expect(
      BoardingPointService.listRecentFrequentPoints(20),
    ).rejects.toBe(failure);
  });

  it("payload nao-lista sem erro e leitura malformada, nao vazio legitimo", async () => {
    mockQueryResult({ data: null, error: null });

    await expect(
      BoardingPointService.listRecentFrequentPoints(20),
    ).rejects.toThrow(/Resposta inesperada/);
  });

  it("lista vazia legitima continua vazia", async () => {
    mockQueryResult({ data: [], error: null });

    await expect(
      BoardingPointService.listRecentFrequentPoints(20),
    ).resolves.toEqual([]);
  });

  it("leitura provada agrega e ordena por ocorrencias", async () => {
    mockQueryResult({
      data: [
        row("loc-1", "Mercado Central"),
        row("loc-2", "Padaria do Bairro"),
        row("loc-1", "Mercado Central"),
      ],
      error: null,
    });

    const points = await BoardingPointService.listRecentFrequentPoints(20);
    expect(points.map((point) => [point.id, point.rides_count])).toEqual([
      ["loc-1", 2],
      ["loc-2", 1],
    ]);
  });
});
