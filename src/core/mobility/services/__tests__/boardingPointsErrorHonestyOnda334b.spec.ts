import { beforeEach, describe, expect, it, vi } from "vitest";
import { supabase } from "@/integrations/supabase";
import { BoardingPointService } from "@/core/mobility/services/BoardingPointService";

vi.mock("@/integrations/supabase", () => ({
  supabase: { from: vi.fn() },
}));

const mockedFrom = vi.mocked(supabase.from);

function mockRead(result: { data: unknown; error: unknown }) {
  const chain: Record<string, unknown> = {};
  chain.select = vi.fn(() => chain);
  chain.not = vi.fn(() => chain);
  chain.order = vi.fn(() => chain);
  chain.limit = vi.fn(() => Promise.resolve(result));
  mockedFrom.mockReturnValue(chain as never);
}

const row = (id: string, name: string) => ({
  pickup_location_id: id,
  pickup_location: { id, name, full_name: `${name} — endereço`, type: null },
});

describe("BoardingPointService.listRecentFrequentPoints — erro != vazio (onda 334B)", () => {
  beforeEach(() => vi.clearAllMocks());

  it("erro de leitura propaga em vez de virar lista vazia afirmada", async () => {
    const failure = new Error("db indisponível");
    mockRead({ data: null, error: failure });
    await expect(
      BoardingPointService.listRecentFrequentPoints(20),
    ).rejects.toBe(failure);
  });

  it("payload fora do contrato (null sem erro) falha fechado, não é 'nenhum ponto'", async () => {
    mockRead({ data: null, error: null });
    await expect(
      BoardingPointService.listRecentFrequentPoints(20),
    ).rejects.toThrow("Resposta inesperada");
  });

  it("payload objeto (não-lista) também falha fechado", async () => {
    mockRead({ data: { id: "x" }, error: null });
    await expect(
      BoardingPointService.listRecentFrequentPoints(20),
    ).rejects.toThrow("Resposta inesperada");
  });

  it("lista vazia provada continua vazia legítima", async () => {
    mockRead({ data: [], error: null });
    await expect(
      BoardingPointService.listRecentFrequentPoints(20),
    ).resolves.toEqual([]);
  });

  it("agrega ocorrências por ponto e ordena pela mais frequente", async () => {
    mockRead({
      data: [row("a", "Padaria Central"), row("b", "Praça Nova"), row("a", "Padaria Central")],
      error: null,
    });
    const points = await BoardingPointService.listRecentFrequentPoints(20);
    expect(points.map((p) => [p.id, p.rides_count])).toEqual([
      ["a", 2],
      ["b", 1],
    ]);
    expect(points[0].type).toBe("padaria");
  });

  it("respeita o limite pedido sem inventar pontos", async () => {
    mockRead({
      data: [row("a", "Mercado Um"), row("b", "Mercado Dois"), row("c", "Mercado Três")],
      error: null,
    });
    const points = await BoardingPointService.listRecentFrequentPoints(2);
    expect(points).toHaveLength(2);
  });
});
