import { beforeEach, describe, expect, it, vi } from "vitest";
import { supabase } from "@/integrations/supabase";
import { RideReportsService } from "../RideReportsService";

// Onda290b: as leituras de RideReportsService convertiam falha em vazio —
// listReports erro -> [], getReportStats erro -> stats zeradas,
// getReportById erro -> null. Na moderacao isso afirmava "nenhuma
// denuncia / fila limpa" durante falha de rede/RLS. Erro != vazio: a
// falha propaga (admin/hook expoem isError + retry); so vazio/ausencia
// provados continuam []/null/zero.

vi.mock("@/integrations/supabase", () => ({
  supabase: { from: vi.fn(), rpc: vi.fn() },
}));

const mockedFrom = vi.mocked(supabase.from);

function mockQueryResult(result: { data: unknown; error: unknown }) {
  const builder: Record<string, unknown> = {};
  for (const method of ["select", "order", "eq", "limit", "range"]) {
    builder[method] = vi.fn(() => builder);
  }
  builder.maybeSingle = vi.fn(() => Promise.resolve(result));
  builder.then = (
    resolve: (value: typeof result) => unknown,
    reject?: (reason: unknown) => unknown,
  ) => Promise.resolve(result).then(resolve, reject);
  mockedFrom.mockReturnValue(builder as never);
  return builder;
}

describe("RideReportsService erro != vazio (onda290b)", () => {
  beforeEach(() => {
    mockedFrom.mockReset();
  });

  it("listReports: erro propaga, nunca vira lista vazia", async () => {
    const failure = new Error("permission denied for table ride_reports");
    mockQueryResult({ data: null, error: failure });
    await expect(RideReportsService.listReports()).rejects.toBe(failure);
  });

  it("listReports: payload nao-lista sem erro e leitura malformada", async () => {
    mockQueryResult({ data: null, error: null });
    await expect(RideReportsService.listReports()).rejects.toThrow(
      /Resposta inesperada/,
    );
  });

  it("listReports: vazio legitimo continua vazio", async () => {
    mockQueryResult({ data: [], error: null });
    await expect(RideReportsService.listReports()).resolves.toEqual([]);
  });

  it("getReportStats: erro propaga, nunca vira fila zerada", async () => {
    const failure = new Error("network failure");
    mockQueryResult({ data: null, error: failure });
    await expect(RideReportsService.getReportStats()).rejects.toBe(failure);
  });

  it("getReportStats: vazio legitimo continua zero provado", async () => {
    mockQueryResult({ data: [], error: null });
    const stats = await RideReportsService.getReportStats();
    expect(stats.total).toBe(0);
    expect(stats.pending).toBe(0);
  });

  it("getReportById: erro propaga, nunca vira inexistente", async () => {
    const failure = new Error("permission denied");
    mockQueryResult({ data: null, error: failure });
    await expect(RideReportsService.getReportById("r1")).rejects.toBe(failure);
  });

  it("getReportById: ausencia provada continua null", async () => {
    mockQueryResult({ data: null, error: null });
    await expect(RideReportsService.getReportById("r1")).resolves.toBeNull();
  });
});
