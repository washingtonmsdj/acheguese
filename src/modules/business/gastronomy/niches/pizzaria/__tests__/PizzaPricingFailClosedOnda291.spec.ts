/**
 * Onda 291A — precificacao de pizza fail-closed (dinheiro do cliente).
 *
 * Defeito na base: PizzaPricingService aceitava preco negativo/corrompido
 * de tamanho/sabor/borda/addon e devolvia unit_price/line_total negativos
 * (desconto inventado; no carrinho o subtotal negativo e clampado a 0 =
 * pizza gratis), regra de preco desconhecida caia silenciosamente em
 * "highest_price", selecao vazia precificava so o tamanho, fracao NaN
 * passava (validacao tambem: comparacoes com NaN sao falsas) e
 * quantidade/addon invalidos distorciam o total. O caminho comum
 * (GastronomyCartService.provenPrice) ja recusava preco invalido; a
 * fronteira de dinheiro da pizza nao. Preco zero explicito continua
 * valido (item gratuito), ajuste de massa negativo (desconto) continua
 * valido enquanto o unitario nao ficar negativo.
 */
import { describe, expect, it } from "vitest";

import { PizzaPricingService } from "../PizzaPricingService";
import { PizzaValidationService } from "../PizzaValidationService";
import type {
  PizzaDough,
  PizzaEdge,
  PizzaFlavor,
  PizzaPriceRuleType,
  PizzaSize,
} from "../types";

const size = {
  id: "media",
  name: "Media",
  base_price: 15,
  max_flavors: 2,
  is_available: true,
} as PizzaSize;

const flavor = {
  id: "calabresa",
  name: "Calabresa",
  base_price: 40,
  is_available: true,
} as PizzaFlavor;

const edge = {
  id: "catupiry",
  name: "Catupiry",
  price: 8,
  is_available: true,
} as PizzaEdge;

const dough = {
  id: "pan",
  name: "Pan",
  price_adjustment: 5,
  is_available: true,
} as PizzaDough;

function calculate(overrides: Record<string, unknown> = {}) {
  return PizzaPricingService.calculate({
    size,
    flavors: [flavor],
    flavor_selection: [{ flavor_id: "calabresa", fraction: 1 }],
    rule: "highest_price",
    edge,
    dough,
    quantity: 1,
    ...overrides,
  } as Parameters<typeof PizzaPricingService.calculate>[0]);
}

describe("PizzaPricingService fail-closed (onda 291A)", () => {
  it("preco provado continua calculando (controle)", () => {
    expect(calculate().unit_price).toBe(68);
    // Zero explicito e gratuito legitimo, nao corrompido.
    expect(
      calculate({ flavors: [{ ...flavor, base_price: 0 }], edge: null, dough: null })
        .unit_price,
    ).toBe(15);
  });

  it("preco negativo de tamanho/sabor/borda/addon recusa, nao vira desconto", () => {
    expect(() => calculate({ size: { ...size, base_price: -15 } })).toThrow(/Preço inválido/);
    expect(() =>
      calculate({ flavors: [{ ...flavor, base_price: -100 }] }),
    ).toThrow(/Preço inválido/);
    expect(() => calculate({ edge: { ...edge, price: -8 } })).toThrow(/Preço inválido/);
    expect(() =>
      calculate({
        addons: [{ addon_id: "a1", name: "Extra", price: -6, quantity: 1 }],
      }),
    ).toThrow(/Preço inválido/);
  });

  it("preco nao-finito recusa com erro honesto, nao RangeError cru do money", () => {
    expect(() => calculate({ flavors: [{ ...flavor, base_price: Number.NaN }] })).toThrow(
      /Preço inválido/,
    );
    expect(() => calculate({ size: { ...size, base_price: Number.POSITIVE_INFINITY } })).toThrow(
      /Preço inválido/,
    );
    expect(() =>
      calculate({ dough: { ...dough, price_adjustment: Number.NaN } }),
    ).toThrow(/Preço inválido/);
  });

  it("ajuste de massa negativo e desconto valido, mas unitario negativo recusa", () => {
    expect(
      calculate({ dough: { ...dough, price_adjustment: -5 } }).unit_price,
    ).toBe(58);
    expect(() =>
      calculate({ dough: { ...dough, price_adjustment: -1000 } }),
    ).toThrow(/Preço inválido/);
  });

  it("regra de preco desconhecida recusa, nao inventa highest_price", () => {
    expect(() =>
      calculate({ rule: "regra-corrompida" as PizzaPriceRuleType }),
    ).toThrow(/Regra de preço/);
  });

  it("sem sabor nao precifica so o tamanho", () => {
    expect(() => calculate({ flavor_selection: [] })).toThrow(/sabor/);
  });

  it("fracao invalida (NaN/zero/>1) recusa em qualquer regra", () => {
    for (const fraction of [Number.NaN, 0, -0.5, 1.5]) {
      expect(() =>
        calculate({ flavor_selection: [{ flavor_id: "calabresa", fraction }] }),
      ).toThrow(/Fração inválida/);
    }
  });

  it("quantidade invalida recusa, nao distorce o total", () => {
    for (const quantity of [Number.NaN, 0, -2, 1.5]) {
      expect(() => calculate({ quantity })).toThrow(/Quantidade inválida/);
    }
    expect(calculate({ quantity: 2 }).line_total).toBe(136);
  });

  it("addon com quantidade invalida recusa", () => {
    for (const quantity of [Number.NaN, -1, 0.5]) {
      expect(() =>
        calculate({
          addons: [{ addon_id: "a1", name: "Extra", price: 6, quantity }],
        }),
      ).toThrow(/Quantidade inválida/);
    }
  });
});

describe("PizzaValidationService precos/fracao (onda 291A)", () => {
  it("fracao NaN e invalida (comparacao com NaN nao prova nada)", () => {
    const result = PizzaValidationService.validateBuild({
      size,
      flavors: [flavor],
      flavor_selection: [{ flavor_id: "calabresa", fraction: Number.NaN }],
    });
    expect(result.is_valid).toBe(false);
  });

  it("preco negativo no catalogo invalida a montagem (preview nao precifica)", () => {
    for (const params of [
      { size: { ...size, base_price: -1 }, flavors: [flavor] },
      { size, flavors: [{ ...flavor, base_price: -1 }] },
      { size, flavors: [flavor], edge: { ...edge, price: -1 } },
      { size, flavors: [flavor], dough: { ...dough, price_adjustment: Number.NaN } },
    ]) {
      const result = PizzaValidationService.validateBuild({
        flavor_selection: [{ flavor_id: "calabresa", fraction: 1 }],
        ...params,
      });
      expect(result.is_valid).toBe(false);
    }
  });

  it("catalogo provado continua valido (controle)", () => {
    const result = PizzaValidationService.validateBuild({
      size,
      flavors: [flavor],
      flavor_selection: [{ flavor_id: "calabresa", fraction: 1 }],
      edge,
      dough,
    });
    expect(result).toEqual({ is_valid: true, errors: [] });
  });
});
