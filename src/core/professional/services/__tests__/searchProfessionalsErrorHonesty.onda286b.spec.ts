import { beforeEach, describe, expect, it, vi } from "vitest";

// Onda 286B (Busca) — faceta Serviços honesta:
// 1) Erro da query NÃO vira []: a Busca (failedBuckets, onda 283B) só
//    sinaliza falha de bucket se o provider rejeitar; com catch→[] o
//    bucket professionals afirmava "nenhum resultado" em falha real.
// 2) min_rating declarado em SearchFilters/ProfessionalFilters era
//    ignorado pela query — filtro prometido e não aplicado é sucesso
//    falso. Valor inválido falha fechado, nunca busca sem o filtro.

const db = vi.hoisted(() => {
  const calls: Array<[string, ...unknown[]]> = [];
  const state: { result: { data: unknown[] | null; error: { message: string } | null } } = {
    result: { data: [], error: null },
  };
  const builder: Record<string, unknown> = {};
  for (const method of [
    "select",
    "eq",
    "in",
    "ilike",
    "or",
    "gte",
    "lte",
    "neq",
    "order",
    "range",
    "limit",
  ]) {
    builder[method] = (...args: unknown[]) => {
      calls.push([method, ...args]);
      return builder;
    };
  }
  builder.then = (
    resolve: (value: typeof state.result) => void,
  ) => resolve(state.result);
  return {
    calls,
    state,
    from: vi.fn((table: string) => {
      calls.push(["from", table]);
      return builder;
    }),
  };
});

vi.mock("@/integrations/supabase", () => ({ supabase: { from: db.from } }));
vi.mock("@/shared/utils/logger", () => ({
  logger: { error: vi.fn(), warn: vi.fn(), info: vi.fn() },
}));
vi.mock("@/shared/utils/errorTracking", () => ({ trackError: vi.fn() }));
vi.mock("@/core/location", () => ({
  applyTerritoryFilter: (query: unknown) => query,
}));
vi.mock("@/core/reviews", () => ({ ReviewsService: {} }));
vi.mock("@/core/public-identity", () => ({ PublicIdentityService: {} }));
vi.mock("@/core/contact", () => ({ EntityContactService: {} }));

import { searchProfessionals } from "../professional.queries";

beforeEach(() => {
  db.calls.length = 0;
  db.from.mockClear();
  db.state.result = { data: [], error: null };
});

describe("searchProfessionals erro != vazio (onda 286B)", () => {
  it("rejeita quando a query falha, nunca resolve []", async () => {
    db.state.result = { data: null, error: { message: "db unavailable" } };
    await expect(searchProfessionals("pedreiro")).rejects.toThrow(
      "db unavailable",
    );
  });

  it("vazio real continua [] (sem erro, sem resultado)", async () => {
    await expect(searchProfessionals("pedreiro")).resolves.toEqual([]);
  });

  it("honra min_rating com gte(rating) antes do limite", async () => {
    await searchProfessionals("pedreiro", { min_rating: 4 });
    const gteIndex = db.calls.findIndex(
      ([method, column]) => method === "gte" && column === "rating",
    );
    const limitIndex = db.calls.findIndex(([method]) => method === "limit");
    expect(gteIndex).toBeGreaterThanOrEqual(0);
    expect(db.calls[gteIndex]).toEqual(["gte", "rating", 4]);
    expect(gteIndex).toBeLessThan(limitIndex);
  });

  it("sem min_rating não inventa filtro de rating", async () => {
    await searchProfessionals("pedreiro");
    expect(
      db.calls.some(([method, column]) => method === "gte" && column === "rating"),
    ).toBe(false);
  });

  it.each([Number.NaN, -1, 5.5, Number.POSITIVE_INFINITY])(
    "min_rating inválido (%s) falha fechado sem consultar",
    async (minRating) => {
      await expect(
        searchProfessionals("pedreiro", { min_rating: minRating }),
      ).rejects.toThrow(RangeError);
      expect(db.from).not.toHaveBeenCalled();
    },
  );
});
