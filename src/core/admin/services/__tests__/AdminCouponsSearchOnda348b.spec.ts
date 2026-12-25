import { beforeEach, describe, expect, it, vi } from "vitest";

// Onda 348B (busca): a busca admin de cupons (/admin/cupons,
// placeholder "Buscar cupons...") so casava `codigo` via ilike de
// frase; empresa exibida na tabela e titulo/descricao do detalhe
// nunca casavam ("farmacia" nao achava o cupom da Farmacia Sao
// Jose) e termo impesquisavel ("%%%") sanitizava para null e a
// query rodava SEM filtro, listando todos como se tivessem casado.
// Correcao: SSOT buildSafeOrILikeFilter em
// codigo/titulo/description/business_name (termo exato + variante
// sem acento) e impesquisavel falha fechado sem consultar.

type Payload = {
  data: unknown[] | null;
  error: { message: string } | null;
  count?: number | null;
};

const mocks = vi.hoisted(() => {
  const builders: Array<Record<string, ReturnType<typeof vi.fn>>> = [];
  const mockFrom = vi.fn(() => {
    const builder = builders.shift();
    if (!builder) throw new Error("No query builder queued");
    return builder;
  });

  function queueBuilder(payload: Payload) {
    const builder: Record<string, ReturnType<typeof vi.fn>> = {};
    for (const method of ["select", "eq", "ilike", "or", "order", "range"]) {
      builder[method] = vi.fn(() => builder);
    }
    builder.then = vi.fn(
      (
        resolve: (value: Payload) => unknown,
        reject?: (reason: unknown) => unknown,
      ) => Promise.resolve(payload).then(resolve, reject),
    );
    builders.push(builder);
    return builder;
  }

  return { builders, mockFrom, queueBuilder };
});

vi.mock("@/integrations/supabase", () => ({
  supabase: { from: mocks.mockFrom },
}));

import { adminCouponsService } from "../AdminCouponsService";

const row = {
  id: "coupon-1",
  codigo: "BEMVINDO10",
  titulo: "Desconto de boas-vindas",
  description: "Valido na primeira compra",
  desconto: "10",
  tipo: "porcentagem",
  max_usos: 100,
  usos: 2,
  is_active: true,
  validade: null,
  created_at: "2026-01-01T00:00:00.000Z",
  updated_at: "2026-01-01T00:00:00.000Z",
  business_name: "Farmácia São José",
  business_logo: null,
  neighborhood: null,
};

beforeEach(() => {
  mocks.builders.length = 0;
  mocks.mockFrom.mockClear();
});

describe("AdminCouponsService busca SSOT (onda 348B)", () => {
  it("termo casa codigo/titulo/description/business_name com variante sem acento", async () => {
    const builder = mocks.queueBuilder({ data: [row], error: null, count: 1 });

    const result = await adminCouponsService.getAllCoupons({
      search: "farmacia",
    });

    expect(result.total).toBe(1);
    expect(builder.ilike).not.toHaveBeenCalled();
    expect(builder.or).toHaveBeenCalledTimes(1);
    const filter = builder.or.mock.calls[0][0] as string;
    for (const column of ["codigo", "titulo", "description", "business_name"]) {
      expect(filter).toContain(`${column}.ilike.%farmacia%`);
      expect(filter).toContain(`${column}.ilike.%f_rm____%`);
    }
  });

  it("impesquisavel falha fechado sem consultar nem listar todos", async () => {
    // Recusa explícita (onda 286), sem consultar nem listar todos.
    await expect(
      adminCouponsService.getAllCoupons({
        search: "%%%",
        page: 2,
        limit: 20,
      }),
    ).rejects.toThrow("Busca invalida");
    expect(mocks.mockFrom).not.toHaveBeenCalled();
  });

  it("so espacos nao filtra e lista normalmente", async () => {
    const builder = mocks.queueBuilder({ data: [row], error: null, count: 1 });

    const result = await adminCouponsService.getAllCoupons({ search: "   " });

    expect(result.total).toBe(1);
    expect(builder.or).not.toHaveBeenCalled();
    expect(builder.ilike).not.toHaveBeenCalled();
  });

  it("sem busca mantem filtro de status sem filtro de texto", async () => {
    const builder = mocks.queueBuilder({ data: [row], error: null, count: 1 });

    await adminCouponsService.getAllCoupons({ status: "active" });

    expect(builder.eq).toHaveBeenCalledWith("is_active", true);
    // O único or() é o de validade do status ativo — nenhum filtro de
    // texto (ilike) sem busca.
    expect(builder.or).toHaveBeenCalledTimes(1);
    expect(builder.or).toHaveBeenCalledWith(
      expect.stringMatching(/^validade\.is\.null,validade\.gt\./),
    );
    expect(builder.ilike).not.toHaveBeenCalled();
  });

  it("erro do banco propaga, nunca vira lista vazia", async () => {
    mocks.queueBuilder({
      data: null,
      error: { message: "boom" },
      count: null,
    });

    await expect(
      adminCouponsService.getAllCoupons({ search: "farmacia" }),
    ).rejects.toMatchObject({ message: "boom" });
  });
});
