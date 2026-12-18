import { beforeEach, describe, expect, it, vi } from "vitest";
import { operationalDiagnosticsService } from "@/core/admin/services/OperationalDiagnosticsService";

const supabaseMock = vi.hoisted(() => ({
  from: vi.fn(),
}));

vi.mock("@/integrations/supabase", () => ({
  supabase: supabaseMock,
}));

type QueryOutcome =
  | { error: { message?: string; code?: string } | null; count?: number | null }
  | Error;

function mockTables(outcomes: Record<string, QueryOutcome>) {
  supabaseMock.from.mockImplementation((table: string) => ({
    select: () => {
      const outcome = outcomes[table];
      return outcome instanceof Error
        ? Promise.reject(outcome)
        : Promise.resolve(outcome);
    },
  }));
}

const required = { table: "locations", label: "Território", required: true };
const optional = { table: "pickup_points", label: "Pontos", required: false };

describe("OperationalDiagnosticsService (onda 311)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("confirma ok só com contagem exata válida, incluindo zero real", async () => {
    mockTables({
      locations: { error: null, count: 0 },
      pickup_points: { error: null, count: 42 },
    });

    const results = await operationalDiagnosticsService.checkTables([
      required,
      optional,
    ]);

    expect(results).toEqual([
      { ...required, state: "ok", detail: "0 registros" },
      { ...optional, state: "ok", detail: "42 registros" },
    ]);
    expect(supabaseMock.from).toHaveBeenCalledWith("locations");
  });

  it("count nulo/negativo/fracionário é erro, nunca zero inventado", async () => {
    for (const count of [null, undefined, -1, 1.5, Number.NaN]) {
      mockTables({ locations: { error: null, count } });
      const [result] = await operationalDiagnosticsService.checkTables([required]);
      expect(result.state).toBe("error");
      expect(result.detail).not.toContain("0 registros");
    }
  });

  it("permissão negada e coluna ausente não viram tabela ausente", async () => {
    mockTables({
      locations: {
        error: { message: "permission denied for relation locations", code: "42501" },
      },
      pickup_points: {
        error: { message: 'column pickup_points.x does not exist', code: "42703" },
      },
    });

    const results = await operationalDiagnosticsService.checkTables([
      required,
      optional,
    ]);

    expect(results.map((r) => r.state)).toEqual(["error", "error"]);
    expect(results[0].detail).toContain("permission denied");
  });

  it("PGRST116 não prova tabela ausente; 42P01/PGRST205 provam", async () => {
    mockTables({
      locations: {
        error: { message: "JSON object requested, multiple (or no) rows returned", code: "PGRST116" },
      },
      pickup_points: {
        error: {
          message: "Could not find the table 'public.pickup_points' in the schema cache",
          code: "PGRST205",
        },
      },
    });

    const results = await operationalDiagnosticsService.checkTables([
      required,
      optional,
    ]);

    expect(results[0].state).toBe("error");
    // Opcional ausente é "não provisionada", não alarme de ausente.
    expect(results[1].state).toBe("not_provisioned");
  });

  it("obrigatória ausente é missing; opcional ausente é not_provisioned", async () => {
    mockTables({
      locations: { error: { message: 'relation "locations" does not exist', code: "42P01" } },
      pickup_points: { error: { message: 'relation "pickup_points" does not exist' } },
    });

    const results = await operationalDiagnosticsService.checkTables([
      required,
      optional,
    ]);

    expect(results.map((r) => r.state)).toEqual(["missing", "not_provisioned"]);
  });

  it("rejeição de uma tabela não derruba o diagnóstico das demais", async () => {
    mockTables({
      locations: new Error("network timeout"),
      pickup_points: { error: null, count: 7 },
    });

    const results = await operationalDiagnosticsService.checkTables([
      required,
      optional,
    ]);

    expect(results).toEqual([
      { ...required, state: "error", detail: "network timeout" },
      { ...optional, state: "ok", detail: "7 registros" },
    ]);
  });

  it("erro sem mensagem ganha detalhe, não string vazia", async () => {
    mockTables({ locations: { error: { message: "   " } } });

    const [result] = await operationalDiagnosticsService.checkTables([required]);

    expect(result.state).toBe("error");
    expect(result.detail).toBe("Erro ao consultar tabela");
  });

  it("definição duplicada/inválida falha antes de consultar", async () => {
    mockTables({ locations: { error: null, count: 1 } });

    await expect(
      operationalDiagnosticsService.checkTables([required, { ...required }]),
    ).rejects.toThrow("duplicada");
    await expect(
      operationalDiagnosticsService.checkTables([
        { table: " ", label: "X", required: true },
      ]),
    ).rejects.toThrow("inválida");
    expect(supabaseMock.from).not.toHaveBeenCalled();
  });
});
