import { beforeEach, describe, expect, it, vi } from "vitest";

// Onda 286 (admin painel/cupons): filtro ou busca nao aplicaveis
// viravam "sem filtro" em silencio (todos os cupons como se
// fossem o resultado pedido), count ausente virava total 0 com
// linhas na tela, o filtro "Ativo" incluia cupom vencido e a
// linha com dados invalidos perdia a marca ao ser saneada.

type QueryPayload<T> = {
  data: T[] | null;
  error: { message?: string | null } | null;
  count?: number | null;
};

const supabaseMocks = vi.hoisted(() => {
  const builders: Array<Record<string, ReturnType<typeof vi.fn>>> = [];
  const mockFrom = vi.fn(() => {
    const builder = builders.shift();
    if (!builder) throw new Error("No query builder queued");
    return builder;
  });

  function queueBuilder<T>(payload: QueryPayload<T>) {
    const builder: Record<string, ReturnType<typeof vi.fn>> = {};
    for (const method of [
      "select",
      "update",
      "delete",
      "eq",
      "ilike",
      "or",
      "not",
      "lte",
      "order",
      "range",
    ]) {
      builder[method] = vi.fn(() => builder);
    }
    builder.then = vi.fn(
      (
        resolve: (value: QueryPayload<T>) => unknown,
        reject?: (reason: unknown) => unknown,
      ) => Promise.resolve(payload).then(resolve, reject),
    );
    builders.push(builder);
    return builder;
  }

  return { builders, mockFrom, queueBuilder };
});

vi.mock("@/integrations/supabase", () => ({
  supabase: { from: supabaseMocks.mockFrom },
}));

import { adminCouponsService } from "../AdminCouponsService";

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

describe("AdminCouponsService honesto (onda 286)", () => {
  it("busca so com curingas recusa em vez de listar todos", async () => {
    await expect(
      adminCouponsService.getAllCoupons({ search: "%%%" }),
    ).rejects.toThrow("Busca invalida");
  });

  it("status desconhecido recusa em vez de ignorar o filtro", async () => {
    await expect(
      adminCouponsService.getAllCoupons({ status: "promocao" }),
    ).rejects.toThrow("Filtro de status invalido");
  });

  it("pagina/limite invalidos recusam antes de consultar", async () => {
    await expect(adminCouponsService.getAllCoupons({ page: 0 })).rejects.toThrow(
      "Pagina invalida",
    );
    await expect(
      adminCouponsService.getAllCoupons({ limit: 1000 }),
    ).rejects.toThrow("Limite de pagina invalido");
    expect(supabaseMocks.mockFrom).not.toHaveBeenCalled();
  });

  it("count ausente com linhas e erro, nao total 0", async () => {
    supabaseMocks.queueBuilder({ data: [baseRow], error: null, count: null });
    await expect(adminCouponsService.getAllCoupons({})).rejects.toThrow(
      "Resposta invalida",
    );
  });

  it("filtro ativo exclui vencido e filtro vencido so traz validade passada", async () => {
    const active = supabaseMocks.queueBuilder({
      data: [],
      error: null,
      count: 0,
    });
    await adminCouponsService.getAllCoupons({ status: "active" });
    expect(active.eq).toHaveBeenCalledWith("is_active", true);
    expect(active.or).toHaveBeenCalledWith(
      expect.stringMatching(/^validade\.is\.null,validade\.gt\./),
    );

    const expired = supabaseMocks.queueBuilder({
      data: [],
      error: null,
      count: 0,
    });
    await adminCouponsService.getAllCoupons({ status: "expired" });
    expect(expired.not).toHaveBeenCalledWith("validade", "is", null);
    expect(expired.lte).toHaveBeenCalledWith(
      "validade",
      expect.any(String),
    );
  });

  it("linha com dados invalidos segue marcada apos saneamento", async () => {
    supabaseMocks.queueBuilder({
      data: [
        { ...baseRow, usos: -3 },
        { ...baseRow, id: "coupon-2", desconto: "150" },
        { ...baseRow, id: "coupon-3" },
      ],
      error: null,
      count: 3,
    });

    const result = await adminCouponsService.getAllCoupons({});

    expect(result.data.map((coupon) => coupon.invalid_data)).toEqual([
      true,
      true,
      false,
    ]);
    expect(result.data[0].usos).toBe(0);
  });
});
