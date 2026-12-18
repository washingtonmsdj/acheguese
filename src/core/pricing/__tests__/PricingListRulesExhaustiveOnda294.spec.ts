import { beforeEach, describe, expect, it, vi } from "vitest";

// Onda 294A: listRules nao paginava — acima de 1000 regras o PostgREST
// truncava e o painel admin afirmava a lista parcial como completa.

const holder = vi.hoisted(() => ({
  rows: [] as unknown[],
  failFrom: -1,
  ranges: [] as Array<[number, number]>,
}));

vi.mock("@/integrations/supabase", () => ({
  supabase: {
    from: () => {
      const builder: Record<string, unknown> = {};
      let from = 0;
      let to = Number.MAX_SAFE_INTEGER;
      for (const m of ["select", "order", "eq", "or", "limit", "insert", "update"]) {
        builder[m] = () => builder;
      }
      builder["range"] = (f: number, t: number) => {
        from = f;
        to = t;
        holder.ranges.push([f, t]);
        return builder;
      };
      builder["then"] = (resolve: (v: unknown) => void) => {
        if (holder.failFrom >= 0 && from >= holder.failFrom) {
          resolve({ data: null, error: { message: "boom" } });
          return;
        }
        resolve({ data: holder.rows.slice(from, to + 1), error: null });
      };
      return builder;
    },
  },
}));
vi.mock("@/core/infrastructure/edge-functions/edgeFunctionBroker", () => ({
  invokeNullableSupabaseBroker: vi.fn(async () => "rule-1"),
  invokeSupabaseBroker: vi.fn(async () => ({})),
}));
vi.mock("@/shared/utils/errorTracking", () => ({ trackError: vi.fn() }));
vi.mock("@/shared/utils/logger", () => ({
  logger: { error: vi.fn(), warn: vi.fn(), info: vi.fn() },
}));

import { PricingService } from "../services/PricingService";

const service = PricingService.getInstance();

function row(i: number) {
  return {
    id: `rule-${i}`,
    mode: "ride",
    name: `Regra ${i}`,
    base_fare: 5,
    price_per_km: 2,
    price_per_minute: 0.5,
    minimum_fare: 8,
    maximum_fare: null,
    is_active: true,
    valid_from: null,
    valid_until: null,
    metadata: {},
    peak_hour_multipliers: [],
    additional_fees: [],
  };
}

beforeEach(() => {
  holder.rows = [];
  holder.failFrom = -1;
  holder.ranges = [];
  service.clearCache();
});

describe("listRules exaustivo (onda 294A)", () => {
  it("pagina alem do teto de 1000 e devolve todas as regras", async () => {
    holder.rows = Array.from({ length: 1005 }, (_, i) => row(i));
    const rules = await service.listRules(true);
    expect(rules).toHaveLength(1005);
    expect(holder.ranges).toEqual([
      [0, 999],
      [1000, 1999],
    ]);
  });

  it("erro na segunda pagina rejeita em vez de devolver parcial", async () => {
    holder.rows = Array.from({ length: 1005 }, (_, i) => row(i));
    holder.failFrom = 1000;
    await expect(service.listRules(true)).rejects.toBeTruthy();
  });
});
