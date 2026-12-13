import { beforeEach, describe, expect, it, vi } from "vitest";

// Pagamentos onda 22: dinheiro de promocao cru no AdminPromotionsService.
// A leitura devolvia discount_value/min_purchase/max_discount crus
// (negativo, NaN, >2 casas e percentual >100 passavam), as estatisticas
// somavam o valor cru vezes usage_count cru (desconto negativo
// subtraia do total) e a escrita gravava qualquer valor direto.
// Fail-closed pelo SSOT parseFareMoney: leitura invalida vira ausencia,
// estatistica so soma valor valido e conta a linha suja em
// invalidMoneyRows, escrita invalida e recusada sem tocar o banco e
// validateCode nao valida promocao com valor invalido.

type QueryPayload<T> = {
  data: T[] | null;
  error: { message?: string | null } | null;
  count?: number | null;
};

type SinglePayload<T> = {
  data: T | null;
  error: { message?: string | null } | null;
  count?: number | null;
};

type Builder<T> = PromiseLike<QueryPayload<T>> & {
  select: ReturnType<typeof vi.fn>;
  insert: ReturnType<typeof vi.fn>;
  update: ReturnType<typeof vi.fn>;
  delete: ReturnType<typeof vi.fn>;
  eq: ReturnType<typeof vi.fn>;
  or: ReturnType<typeof vi.fn>;
  lt: ReturnType<typeof vi.fn>;
  gt: ReturnType<typeof vi.fn>;
  gte: ReturnType<typeof vi.fn>;
  lte: ReturnType<typeof vi.fn>;
  not: ReturnType<typeof vi.fn>;
  order: ReturnType<typeof vi.fn>;
  range: ReturnType<typeof vi.fn>;
  limit: ReturnType<typeof vi.fn>;
  single: ReturnType<typeof vi.fn>;
};

const supabaseMocks = vi.hoisted(() => {
  const builders: Array<Builder<unknown>> = [];
  const mockRpc = vi.fn();
  const mockFrom = vi.fn(() => {
    const builder = builders.shift();
    if (!builder) throw new Error("No query builder queued");
    return builder;
  });

  function queueBuilder<T>(payload: QueryPayload<T>, singlePayload?: SinglePayload<T>): Builder<T> {
    const builder = {
      select: vi.fn(() => builder),
      insert: vi.fn(() => builder),
      update: vi.fn(() => builder),
      delete: vi.fn(() => builder),
      eq: vi.fn(() => builder),
      or: vi.fn(() => builder),
      lt: vi.fn(() => builder),
      gt: vi.fn(() => builder),
      gte: vi.fn(() => builder),
      lte: vi.fn(() => builder),
      not: vi.fn(() => builder),
      order: vi.fn(() => builder),
      range: vi.fn(() => builder),
      limit: vi.fn(() => builder),
      single: vi.fn(() => Promise.resolve(singlePayload ?? { data: null, error: null })),
      then: (resolve: (value: QueryPayload<T>) => unknown, reject?: (reason: unknown) => unknown) =>
        Promise.resolve(payload).then(resolve, reject),
    } as Builder<T>;

    builders.push(builder as Builder<unknown>);
    return builder;
  }

  return { builders, mockFrom, mockRpc, queueBuilder };
});

vi.mock("@/integrations/supabase", () => ({
  supabase: {
    from: supabaseMocks.mockFrom,
    rpc: supabaseMocks.mockRpc,
  },
}));

import { adminPromotionsService } from "../AdminPromotionsService";

const baseRow = {
  id: "promo-1",
  business_id: "business-1",
  code: "BEMVINDO10",
  title: "Desconto de boas-vindas",
  description: null,
  type: "fixed" as const,
  discount_value: 10,
  min_purchase: 50,
  max_discount: null,
  usage_limit: null,
  usage_count: 2,
  starts_at: "2026-01-01T00:00:00.000Z",
  expires_at: null,
  is_active: true,
  created_at: "2026-01-01T00:00:00.000Z",
  updated_at: "2026-01-01T00:00:00.000Z",
};

beforeEach(() => {
  supabaseMocks.builders.length = 0;
  supabaseMocks.mockFrom.mockClear();
  supabaseMocks.mockRpc.mockClear();
});

describe("AdminPromotionsService money fail-closed (onda 22)", () => {
  it("leitura: dinheiro invalido vira ausencia e valido passa (inclusive string DECIMAL)", async () => {
    supabaseMocks.queueBuilder({
      data: [
        { ...baseRow, discount_value: -50, min_purchase: "abc", max_discount: 10.999 },
        { ...baseRow, id: "promo-2", type: "percentage", discount_value: 150 },
        { ...baseRow, id: "promo-3", discount_value: "100.00", usage_count: 2.5 },
      ],
      error: null,
      count: 3,
    });

    const result = await adminPromotionsService.getAllPromotions();

    expect(result.data[0].discount_value).toBeUndefined();
    expect(result.data[0].min_purchase).toBeUndefined();
    expect(result.data[0].max_discount).toBeUndefined();
    expect(result.data[1].discount_value).toBeUndefined();
    expect(result.data[2].discount_value).toBe(100);
    expect(result.data[2].usage_count).toBe(0);
  });

  it("estatisticas: so soma desconto valido, conta linha suja e sanitiza usage_count", async () => {
    supabaseMocks.queueBuilder({
      data: [
        { ...baseRow, discount_value: 10, usage_count: 2 },
        { ...baseRow, id: "promo-2", discount_value: -5, usage_count: 3 },
        { ...baseRow, id: "promo-3", type: "percentage", discount_value: 150, usage_count: 1 },
        { ...baseRow, id: "promo-4", discount_value: null, usage_count: 2.5 },
      ],
      error: null,
    });

    const stats = await adminPromotionsService.getStats();

    expect(stats.totalDiscountValue).toBe(20);
    expect(stats.invalidMoneyRows).toBe(2);
    expect(stats.totalUsage).toBe(6);
  });

  it("escrita: create com desconto negativo e recusado sem tocar o banco", async () => {
    const created = await adminPromotionsService.createPromotion({
      code: "RUIM",
      title: "Promocao ruim",
      type: "fixed",
      discount_value: -1,
      starts_at: "2026-01-01T00:00:00.000Z",
      is_active: true,
    });

    expect(created).toBeNull();
    expect(supabaseMocks.mockFrom).not.toHaveBeenCalled();
  });

  it("escrita: update com percentual acima de 100 e recusado sem tocar o banco", async () => {
    const updated = await adminPromotionsService.updatePromotion("promo-1", {
      type: "percentage",
      discount_value: 101,
    });

    expect(updated).toBe(false);
    expect(supabaseMocks.mockFrom).not.toHaveBeenCalled();
  });

  it("escrita: create valido grava e devolve valores saneados", async () => {
    supabaseMocks.queueBuilder(
      { data: null, error: null },
      { data: { ...baseRow, discount_value: "25.50" }, error: null },
    );

    const created = await adminPromotionsService.createPromotion({
      code: "BEMVINDO10",
      title: "Desconto de boas-vindas",
      type: "fixed",
      discount_value: 25.5,
      starts_at: "2026-01-01T00:00:00.000Z",
      is_active: true,
    });

    expect(created?.discount_value).toBe(25.5);
  });

  it("validateCode: promocao ativa com valor invalido nao valida", async () => {
    supabaseMocks.queueBuilder(
      { data: null, error: null },
      { data: { ...baseRow, discount_value: -20 }, error: null },
    );

    const result = await adminPromotionsService.validateCode("BEMVINDO10");

    expect(result.valid).toBe(false);
    expect(result.reason).toBe("Promocao com valor invalido");
  });
});
