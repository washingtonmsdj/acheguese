import { beforeEach, describe, expect, it, vi } from "vitest";

const rpc = vi.fn();

vi.mock("@/integrations/supabase", () => ({
  supabase: { rpc: (...args: unknown[]) => rpc(...args) },
}));
vi.mock("@/shared/utils/logger", () => ({
  logger: { error: vi.fn(), info: vi.fn(), warn: vi.fn() },
}));
vi.mock("@/shared/utils/errorTracking", () => ({ trackError: vi.fn() }));

import { getReviewCount, getReviewStats } from "../reviews.queries";

/**
 * Onda 288A empresas2 — stats de avaliacao: resposta nula/malformada
 * da RPC get_profile_review_stats nao vira "sem avaliacoes" (zero).
 * A RPC (20260715094000) sempre devolve total/average/distribution
 * consistentes; zero legitimo e o zero explicito dela.
 */
describe("getReviewStats erro != vazio (onda 288A empresas2)", () => {
  beforeEach(() => rpc.mockReset());

  it("zero explicito e consistente da RPC continua sendo sem avaliacoes", async () => {
    rpc.mockResolvedValue({
      data: {
        total: 0,
        average: 0,
        distribution: { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 },
      },
      error: null,
    });

    await expect(getReviewStats("p1", "business")).resolves.toMatchObject({
      total: 0,
      average: 0,
      total_reviews: 0,
      average_rating: 0,
    });
    await expect(getReviewCount("p1", "business")).resolves.toBe(0);
  });

  it("stats reais consistentes passam intactas", async () => {
    rpc.mockResolvedValue({
      data: {
        total: 4,
        average: 4.3,
        distribution: { 1: 0, 2: 0, 3: 1, 4: 1, 5: 2 },
      },
      error: null,
    });

    await expect(getReviewStats("p1", "business")).resolves.toMatchObject({
      total: 4,
      average: 4.3,
      distribution: { 1: 0, 2: 0, 3: 1, 4: 1, 5: 2 },
    });
  });

  it.each([
    ["data nula sem erro", null],
    ["objeto vazio", {}],
    ["sem distribution", { total: 0, average: 0 }],
    [
      "distribution incompleta",
      { total: 0, average: 0, distribution: { 5: 0 } },
    ],
    [
      "total diverge da distribution",
      {
        total: 3,
        average: 5,
        distribution: { 1: 0, 2: 0, 3: 0, 4: 0, 5: 1 },
      },
    ],
    [
      "media nao veio da distribution",
      {
        total: 2,
        average: 5,
        distribution: { 1: 2, 2: 0, 3: 0, 4: 0, 5: 0 },
      },
    ],
    [
      "zero com media positiva",
      {
        total: 0,
        average: 4.5,
        distribution: { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 },
      },
    ],
    [
      "contagem negativa/fracionaria",
      {
        total: 1,
        average: 5,
        distribution: { 1: -0.5, 2: 0, 3: 0, 4: 0, 5: 1.5 },
      },
    ],
    [
      "numeros como texto",
      {
        total: "0",
        average: "0",
        distribution: { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 },
      },
    ],
  ])("%s rejeita em vez de afirmar zero", async (_label, data) => {
    rpc.mockResolvedValue({ data, error: null });

    await expect(getReviewStats("p1", "business")).rejects.toThrow(
      "invalid response",
    );
  });

  it("erro da RPC continua propagando", async () => {
    rpc.mockResolvedValue({ data: null, error: new Error("rpc down") });

    await expect(getReviewStats("p1", "business")).rejects.toThrow("rpc down");
  });
});
