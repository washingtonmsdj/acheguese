import { beforeEach, describe, expect, it, vi } from "vitest";

// Pagamentos onda 24: desconto/contagem de cupom crus no
// AdminCouponsService. A leitura devolvia usos/max_usos crus
// (negativo, fracionario, NaN), as estatisticas somavam usos cru
// (uso negativo SUBTRAIA do total) e comparavam validade como
// string, e a escrita gravava qualquer desconto ("150%", valor
// negativo, texto vazio). Fail-closed pelo SSOT couponDiscount:
// leitura invalida vira 0/null, estatistica so soma uso valido e
// conta a linha suja em invalidRows, escrita invalida e recusada
// sem tocar o banco.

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
  ilike: ReturnType<typeof vi.fn>;
  order: ReturnType<typeof vi.fn>;
  range: ReturnType<typeof vi.fn>;
  maybeSingle: ReturnType<typeof vi.fn>;
  single: ReturnType<typeof vi.fn>;
};

const supabaseMocks = vi.hoisted(() => {
  const builders: Array<Builder<unknown>> = [];
  const mockFrom = vi.fn(() => {
    const builder = builders.shift();
    if (!builder) throw new Error("No query builder queued");
    return builder;
  });

  function queueBuilder<T>(
    payload: QueryPayload<T>,
    singlePayload?: SinglePayload<T>,
  ): Builder<T> {
    const builder = {
      select: vi.fn(() => builder),
      insert: vi.fn(() => builder),
      update: vi.fn(() => builder),
      delete: vi.fn(() => builder),
      eq: vi.fn(() => builder),
      ilike: vi.fn(() => builder),
      order: vi.fn(() => builder),
      range: vi.fn(() => builder),
      maybeSingle: vi.fn(() =>
        Promise.resolve(singlePayload ?? { data: null, error: null }),
      ),
      single: vi.fn(() =>
        Promise.resolve(singlePayload ?? { data: null, error: null }),
      ),
      then: (
        resolve: (value: QueryPayload<T>) => unknown,
        reject?: (reason: unknown) => unknown,
      ) => Promise.resolve(payload).then(resolve, reject),
    } as Builder<T>;

    builders.push(builder as Builder<unknown>);
    return builder;
  }

  return { builders, mockFrom, queueBuilder };
});

vi.mock("@/integrations/supabase", () => ({
  supabase: {
    from: supabaseMocks.mockFrom,
  },
}));

import { adminCouponsService } from "../AdminCouponsService";
import {
  isCouponDiscountValid,
  parseCouponDiscountValue,
  resolveCouponAvailability,
} from "@/core/business/services/couponDiscount";

const baseRow = {
  id: "coupon-1",
  codigo: "BEMVINDO10",
  titulo: "Desconto de boas-vindas",
  description: null,
  desconto: "10",
  tipo: "porcentagem",
  max_usos: 100,
  usos: 2,
  is_active: true,
  validade: null,
  created_at: "2026-01-01T00:00:00.000Z",
  updated_at: "2026-01-01T00:00:00.000Z",
  business_name: null,
  business_logo: null,
  neighborhood: null,
};

beforeEach(() => {
  supabaseMocks.builders.length = 0;
  supabaseMocks.mockFrom.mockClear();
});

describe("couponDiscount SSOT (onda 24)", () => {
  it("percentual: aceita numero com % e virgula, recusa 0, >100 e texto", () => {
    expect(parseCouponDiscountValue("10", "porcentagem")).toBe(10);
    expect(parseCouponDiscountValue("10%", "porcentagem")).toBe(10);
    expect(parseCouponDiscountValue("10,5%", "porcentagem")).toBe(10.5);
    expect(parseCouponDiscountValue("100", "porcentagem")).toBe(100);
    expect(parseCouponDiscountValue("150", "porcentagem")).toBeNull();
    expect(parseCouponDiscountValue("0", "porcentagem")).toBeNull();
    expect(parseCouponDiscountValue("abc", "porcentagem")).toBeNull();
    expect(isCouponDiscountValid("", "porcentagem")).toBe(false);
  });

  it("valor: aceita dinheiro com R$ e virgula, recusa negativo e >2 casas", () => {
    expect(parseCouponDiscountValue("20", "valor")).toBe(20);
    expect(parseCouponDiscountValue("R$ 20,50", "valor")).toBe(20.5);
    expect(parseCouponDiscountValue("-20", "valor")).toBeNull();
    expect(parseCouponDiscountValue("10.999", "valor")).toBeNull();
    expect(parseCouponDiscountValue("150", "valor")).toBe(150);
  });

  it("brinde: texto livre nao vazio e valido, sem valor numerico", () => {
    expect(isCouponDiscountValid("Vale um brinde", "brinde")).toBe(true);
    expect(parseCouponDiscountValue("Vale um brinde", "brinde")).toBeNull();
    expect(isCouponDiscountValid("  ", "brinde")).toBe(false);
  });

  it("disponibilidade: max_usos NULL e sem limite, nunca 100 inventado", () => {
    expect(resolveCouponAvailability(5, null)).toEqual({
      remaining: null,
      percentUsed: null,
      exhausted: false,
    });
    expect(resolveCouponAvailability(15, 10)).toEqual({
      remaining: 0,
      percentUsed: 100,
      exhausted: true,
    });
    expect(resolveCouponAvailability(-3, 10).remaining).toBe(10);
    expect(resolveCouponAvailability(2.5, 10).remaining).toBe(10);
  });
});

describe("AdminCouponsService fail-closed (onda 24)", () => {
  it("leitura: contagem invalida vira 0/null e valida passa", async () => {
    supabaseMocks.queueBuilder({
      data: [
        { ...baseRow, usos: -3, max_usos: 2.5 },
        { ...baseRow, id: "coupon-2", usos: 7, max_usos: null },
      ],
      error: null,
      count: 2,
    });

    const result = await adminCouponsService.getAllCoupons({});

    expect(result.data[0].usos).toBe(0);
    expect(result.data[0].usos_count).toBe(0);
    expect(result.data[0].max_usos).toBeNull();
    expect(result.data[1].usos).toBe(7);
    expect(result.data[1].max_usos).toBeNull();
  });

  it("estatisticas: so soma uso valido, conta linha suja e validade por data", async () => {
    supabaseMocks.queueBuilder({
      data: [
        { ...baseRow, usos: 2 },
        { ...baseRow, id: "coupon-2", usos: -5 },
        { ...baseRow, id: "coupon-3", desconto: "150", usos: 3 },
        {
          ...baseRow,
          id: "coupon-4",
          usos: 1,
          validade: "2000-01-01T00:00:00.000Z",
        },
        { ...baseRow, id: "coupon-5", usos: 1, validade: "lixo" },
      ],
      error: null,
    });

    const stats = await adminCouponsService.getStats();

    expect(stats.totalUsage).toBe(7);
    expect(stats.invalidRows).toBe(2);
    expect(stats.expired).toBe(1);
    expect(stats.active).toBe(4);
  });

  it("escrita: create com percentual acima de 100 e recusado sem tocar o banco", async () => {
    await expect(
      adminCouponsService.createCoupon({
        codigo: "RUIM",
        desconto: "150",
        tipo: "porcentagem",
      }),
    ).rejects.toThrow("Desconto invalido");
    expect(supabaseMocks.mockFrom).not.toHaveBeenCalled();
  });

  it("escrita: update com max_usos negativo e recusado sem tocar o banco", async () => {
    await expect(
      adminCouponsService.updateCoupon("coupon-1", { max_usos: -1 }),
    ).rejects.toThrow("Limite de usos invalido");
    expect(supabaseMocks.mockFrom).not.toHaveBeenCalled();
  });

  it("escrita: create valido grava e devolve contagens saneadas", async () => {
    supabaseMocks.queueBuilder(
      { data: null, error: null },
      { data: { ...baseRow, usos: 0 }, error: null },
    );

    const created = await adminCouponsService.createCoupon({
      codigo: "BEMVINDO10",
      titulo: "Desconto de boas-vindas",
      desconto: "10",
      tipo: "porcentagem",
      max_usos: 100,
    });

    expect(created.usos).toBe(0);
    expect(created.max_usos).toBe(100);
  });
});
