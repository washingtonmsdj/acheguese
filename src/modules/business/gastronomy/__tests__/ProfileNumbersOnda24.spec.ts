import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  from: vi.fn(),
}));

vi.mock("@/integrations/supabase", () => ({
  supabase: {
    from: mocks.from,
  },
}));

vi.mock("@/core/business/services/resolveGastronomyBusinessId", () => ({
  resolveGastronomyBusinessId: vi.fn(async (id: string) => id),
}));

vi.mock("@/shared/utils/logger", () => ({
  logger: {
    error: vi.fn(),
    warn: vi.fn(),
    info: vi.fn(),
    debug: vi.fn(),
  },
}));

import { validateGastronomyProfileNumbers } from "@/core/business/services/gastronomyProfileNumbers";
import { GastronomyProfileService } from "@/core/business/services/GastronomyProfileService";

const readSource = async () => {
  const { readFileSync } = await import("node:fs");
  const { resolve } = await import("node:path");
  return readFileSync(
    resolve(process.cwd(), "src/core/business/services/GastronomyProfileService.ts"),
    "utf8",
  );
};

/**
 * Onda 24 — a escrita do perfil gastronomico julga os numeros antes do banco.
 *
 * As ondas 3–23 fecharam a acessibilidade das superficies do modulo
 * (gestao na 22, builders do nicho na 23). Ninguem tinha julgado a ESCRITA
 * do perfil da empresa: `GastronomyProfileService.createProfileForBusiness`
 * e `updateProfile` repassavam `delivery_fee`, `minimum_order`,
 * `delivery_time_min/max` e `seating_capacity` crus pro insert/update.
 *
 * O contrato do banco (migration 20260418040000): `delivery_fee` e
 * `minimum_order` sao DECIMAL(10,2) SEM check — negativo e NaN (o numeric
 * do Postgres aceita NaN) gravam e viram desconto inventado / minimo
 * envenenado na leitura do cliente (a lane de clientes fechou a leitura
 * na onda 22 dela; a escrita seguia aberta). Tempos e capacidade tem
 * CHECK > 0 e a trava cruzada max >= min, mas sem portao no app o erro
 * cru do banco (constraint, em ingles) era a unica resposta, e tempo
 * fracionario era arredondado em silencio pelo cast pra INTEGER.
 *
 * Correcao: puro `validateGastronomyProfileNumbers` chamado nas duas
 * escritas antes de qualquer ida ao banco — dinheiro finito >= 0 (zero
 * provado vale: entrega gratis / sem minimo), tempos e capacidade
 * inteiros > 0, max >= min quando os dois vem no mesmo input. Campo
 * ausente (undefined) ou null (limpar a coluna) nao e julgado.
 */

const BUSINESS_ID = "11111111-1111-4111-8111-111111111111";

describe("validateGastronomyProfileNumbers (puros)", () => {
  it("aceita valores validos, incluindo zero provado de dinheiro", () => {
    expect(
      validateGastronomyProfileNumbers({
        delivery_fee: 0,
        minimum_order: 0,
        delivery_time_min: 30,
        delivery_time_max: 45,
        seating_capacity: 20,
      }),
    ).toBeNull();
    expect(
      validateGastronomyProfileNumbers({ delivery_fee: 7.5, minimum_order: 25 }),
    ).toBeNull();
  });

  it("aceita campos ausentes e null (limpar a coluna)", () => {
    expect(validateGastronomyProfileNumbers({})).toBeNull();
    expect(
      validateGastronomyProfileNumbers({
        delivery_fee: null,
        minimum_order: null,
        delivery_time_min: null,
        delivery_time_max: null,
        seating_capacity: null,
      }),
    ).toBeNull();
  });

  it("recusa dinheiro NaN, infinito, negativo ou de tipo errado", () => {
    expect(validateGastronomyProfileNumbers({ delivery_fee: Number.NaN })).toMatch(
      /taxa de entrega/i,
    );
    expect(validateGastronomyProfileNumbers({ delivery_fee: -1 })).toMatch(/taxa de entrega/i);
    expect(
      validateGastronomyProfileNumbers({ delivery_fee: Number.POSITIVE_INFINITY }),
    ).toMatch(/taxa de entrega/i);
    expect(
      validateGastronomyProfileNumbers({
        delivery_fee: "7.50" as unknown as number,
      }),
    ).toMatch(/taxa de entrega/i);
    expect(validateGastronomyProfileNumbers({ minimum_order: Number.NaN })).toMatch(
      /pedido minimo/i,
    );
    expect(validateGastronomyProfileNumbers({ minimum_order: -10 })).toMatch(/pedido minimo/i);
  });

  it("recusa tempos nao inteiros ou nao positivos (o CHECK do banco, no app)", () => {
    expect(validateGastronomyProfileNumbers({ delivery_time_min: 0 })).toMatch(/tempo minimo/i);
    expect(validateGastronomyProfileNumbers({ delivery_time_min: -5 })).toMatch(/tempo minimo/i);
    expect(validateGastronomyProfileNumbers({ delivery_time_min: 12.5 })).toMatch(
      /tempo minimo/i,
    );
    expect(validateGastronomyProfileNumbers({ delivery_time_max: 0 })).toMatch(/tempo maximo/i);
    expect(validateGastronomyProfileNumbers({ delivery_time_max: Number.NaN })).toMatch(
      /tempo maximo/i,
    );
  });

  it("recusa tempo maximo menor que o minimo no mesmo input", () => {
    expect(
      validateGastronomyProfileNumbers({ delivery_time_min: 45, delivery_time_max: 30 }),
    ).toMatch(/nao pode ser menor/i);
    expect(
      validateGastronomyProfileNumbers({ delivery_time_min: 30, delivery_time_max: 30 }),
    ).toBeNull();
  });

  it("recusa capacidade nao inteira ou nao positiva", () => {
    expect(validateGastronomyProfileNumbers({ seating_capacity: 0 })).toMatch(/capacidade/i);
    expect(validateGastronomyProfileNumbers({ seating_capacity: -3 })).toMatch(/capacidade/i);
    expect(validateGastronomyProfileNumbers({ seating_capacity: 10.5 })).toMatch(/capacidade/i);
  });
});

describe("GastronomyProfileService — portao antes do banco", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("create com minimum_order NaN devolve erro em PT e nao toca o banco", async () => {
    const result = await GastronomyProfileService.createProfileForBusiness({
      business_id: BUSINESS_ID,
      cuisine_type: "Pizzaria",
      price_range: "$$",
      minimum_order: Number.NaN,
    });

    expect(result.data).toBeNull();
    expect(result.error).toMatch(/pedido minimo/i);
    expect(mocks.from).not.toHaveBeenCalled();
  });

  it("update com delivery_fee negativo devolve erro em PT e nao toca o banco", async () => {
    const result = await GastronomyProfileService.updateProfile(BUSINESS_ID, {
      delivery_fee: -5,
    });

    expect(result.data).toBeNull();
    expect(result.error).toMatch(/taxa de entrega/i);
    expect(mocks.from).not.toHaveBeenCalled();
  });

  it("update com tempos invertidos devolve erro em PT e nao toca o banco", async () => {
    const result = await GastronomyProfileService.updateProfile(BUSINESS_ID, {
      delivery_time_min: 60,
      delivery_time_max: 30,
    });

    expect(result.data).toBeNull();
    expect(result.error).toMatch(/nao pode ser menor/i);
    expect(mocks.from).not.toHaveBeenCalled();
  });

  it("update valido chega ao banco com os numeros crus provados", async () => {
    const profileRow = {
      id: "profile-1",
      business_id: BUSINESS_ID,
      cuisine_type: "Pizzaria",
    };

    const terminal = {
      maybeSingle: vi.fn(async () => ({ data: { id: "x" }, error: null })),
      single: vi.fn(async () => ({ data: profileRow, error: null })),
    };
    const builder: Record<string, unknown> = {};
    for (const method of ["select", "update", "insert", "eq", "order", "limit"]) {
      builder[method] = vi.fn(() => builder);
    }
    builder.maybeSingle = terminal.maybeSingle;
    builder.single = terminal.single;
    mocks.from.mockReturnValue(builder);

    const result = await GastronomyProfileService.updateProfile(BUSINESS_ID, {
      delivery_fee: 0,
      minimum_order: 20,
      delivery_time_min: 30,
      delivery_time_max: 45,
    });

    expect(result.error).toBeNull();
    expect(result.data).toEqual(profileRow);
    expect(mocks.from).toHaveBeenCalledWith("gastronomy_profiles");
    const updateArg = (builder.update as ReturnType<typeof vi.fn>).mock.calls[0][0] as Record<
      string,
      unknown
    >;
    expect(updateArg.delivery_fee).toBe(0);
    expect(updateArg.minimum_order).toBe(20);
  });

  it("fiacao: as duas escritas chamam o validador", async () => {
    const source = await readSource();
    const createBlock = source.slice(
      source.indexOf("async createProfileForBusiness"),
      source.indexOf("async updateProfile"),
    );
    const updateBlock = source.slice(source.indexOf("async updateProfile"));
    expect(createBlock).toContain("validateGastronomyProfileNumbers(input)");
    expect(updateBlock).toContain("validateGastronomyProfileNumbers(input)");
  });
});
