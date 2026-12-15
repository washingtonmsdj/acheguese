import { describe, expect, it } from "vitest";
import {
  normalizeCreateMenuPromotion,
  normalizeUpdateMenuPromotion,
  toMenuPromotionUpdatePatch,
} from "../menuPromotionWrite";
import type { MenuPromotion } from "../../types/gastronomyMenu";

const BUSINESS = "11111111-1111-4111-8111-111111111111";
const ITEM = "22222222-2222-4222-8222-222222222222";

const base = {
  business_id: BUSINESS,
  title: "  Pizza em dobro  ",
  discount_type: "percentage" as const,
  discount_value: 20,
  valid_from: "2026-12-01T00:00:00.000Z",
  valid_until: "2026-12-31T23:59:59.000Z",
};

const existing: MenuPromotion = {
  id: "33333333-3333-4333-8333-333333333333",
  business_id: BUSINESS,
  title: "Pizza em dobro",
  discount_type: "percentage",
  discount_value: 50,
  rules: {},
  applicable_scope: "all",
  applicable_items: [],
  valid_from: base.valid_from,
  valid_until: base.valid_until,
  is_active: true,
  created_at: base.valid_from,
  updated_at: base.valid_from,
};

describe("normalizeCreateMenuPromotion", () => {
  it("aceita valida, apara titulo e nasce inativa sem is_active", () => {
    const result = normalizeCreateMenuPromotion({ ...base });
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.value.title).toBe("Pizza em dobro");
      expect(result.value.is_active).toBe(false);
      expect(result.value.applicable_items).toEqual([]);
      expect(result.value.applicable_scope).toBe("all");
    }
  });

  it("reprova percentual acima de 100, zero e com 3 casas", () => {
    for (const discount_value of [150, 0, -10, 10.001, Number.NaN]) {
      expect(normalizeCreateMenuPromotion({ ...base, discount_value }).ok).toBe(false);
    }
  });

  it("reprova fixed_amount zero e buy_x_get_y fracionario/menor que 2", () => {
    expect(
      normalizeCreateMenuPromotion({ ...base, discount_type: "fixed_amount", discount_value: 0 }).ok,
    ).toBe(false);
    for (const discount_value of [1, 2.5]) {
      expect(
        normalizeCreateMenuPromotion({ ...base, discount_type: "buy_x_get_y", discount_value }).ok,
      ).toBe(false);
    }
    expect(
      normalizeCreateMenuPromotion({ ...base, discount_type: "buy_x_get_y", discount_value: 2 }).ok,
    ).toBe(true);
  });

  it("reprova janela invertida, titulo em branco e is_active nao-booleano", () => {
    expect(
      normalizeCreateMenuPromotion({ ...base, valid_from: base.valid_until, valid_until: base.valid_from }).ok,
    ).toBe(false);
    expect(normalizeCreateMenuPromotion({ ...base, title: "   " }).ok).toBe(false);
    expect(
      normalizeCreateMenuPromotion({ ...base, is_active: "true" as unknown as boolean }).ok,
    ).toBe(false);
  });

  it("deduplica applicable_items e reprova id nao-UUID", () => {
    const ok = normalizeCreateMenuPromotion({ ...base, applicable_items: [ITEM, ITEM] });
    expect(ok.ok && ok.value.applicable_items).toEqual([ITEM]);
    expect(normalizeCreateMenuPromotion({ ...base, applicable_items: ["pizza"] }).ok).toBe(false);
  });

  it("reprova rules nao-objeto e chave de prototipo", () => {
    expect(
      normalizeCreateMenuPromotion({ ...base, rules: [] as never }).ok,
    ).toBe(false);
    expect(
      normalizeCreateMenuPromotion({
        ...base,
        rules: JSON.parse('{"__proto__":{"polluted":true}}'),
      }).ok,
    ).toBe(false);
  });
});

describe("normalizeUpdateMenuPromotion", () => {
  it("valida o estado mesclado: trocar so o tipo pode invalidar o valor", () => {
    // 50 era percentual valido; como buy_x_get_y inteiro >= 2 tambem
    // seria aceito pelo dominio, entao o caso que reprova e o inverso:
    // valor fracionario herdado nao vira buy_x_get_y.
    const fractional = { ...existing, discount_value: 12.5 };
    expect(
      normalizeUpdateMenuPromotion(fractional, { discount_type: "buy_x_get_y" }).ok,
    ).toBe(false);
    expect(normalizeUpdateMenuPromotion(existing, { title: "Novo titulo" }).ok).toBe(true);
  });

  it("business_id e imutavel", () => {
    expect(
      normalizeUpdateMenuPromotion(existing, {
        business_id: "44444444-4444-4444-8444-444444444444",
      }).ok,
    ).toBe(false);
  });

  it("patch de update nao carrega business_id nem applicable_items/scope", () => {
    const result = normalizeUpdateMenuPromotion(existing, { title: "Novo titulo" });
    expect(result.ok).toBe(true);
    if (result.ok) {
      const patch = toMenuPromotionUpdatePatch(result.value);
      expect(patch).not.toHaveProperty("business_id");
      expect(patch).not.toHaveProperty("applicable_items");
      expect(patch).not.toHaveProperty("applicable_scope");
      expect(patch.title).toBe("Novo titulo");
      expect(Object.keys(patch).sort()).toEqual(
        Object.keys(result.value)
          .filter(
            (key) =>
              key !== "business_id" &&
              key !== "applicable_items" &&
              key !== "applicable_scope",
          )
          .sort(),
      );
    }
  });

  it("janela parcial mescla com a existente", () => {
    expect(
      normalizeUpdateMenuPromotion(existing, { valid_until: "2026-11-30T00:00:00.000Z" }).ok,
    ).toBe(false);
  });
});

describe("applicable_scope (fase 2)", () => {
  it("criacao com itens infere selected; selected vazio e nenhum item", () => {
    const withItems = normalizeCreateMenuPromotion({ ...base, applicable_items: [ITEM] });
    expect(withItems.ok && withItems.value.applicable_scope).toBe("selected");
    const none = normalizeCreateMenuPromotion({ ...base, applicable_scope: "selected", applicable_items: [] });
    expect(none.ok && none.value.applicable_scope).toBe("selected");
  });

  it("all com itens reprova; scope invalido reprova", () => {
    expect(normalizeCreateMenuPromotion({ ...base, applicable_scope: "all", applicable_items: [ITEM] }).ok).toBe(false);
    expect(normalizeCreateMenuPromotion({ ...base, applicable_scope: "todos" as never }).ok).toBe(false);
  });

  it("update esvaziando itens mantem selected, nao vira all", () => {
    const selectedExisting = { ...existing, applicable_scope: "selected" as const, applicable_items: [ITEM] };
    const result = normalizeUpdateMenuPromotion(selectedExisting, { applicable_items: [] });
    expect(result.ok && result.value.applicable_scope).toBe("selected");
    expect(result.ok && result.value.applicable_items).toEqual([]);
  });

  it("voltar para all exige scope all com lista limpa explicita", () => {
    const selectedExisting = { ...existing, applicable_scope: "selected" as const, applicable_items: [ITEM] };
    expect(normalizeUpdateMenuPromotion(selectedExisting, { applicable_scope: "all" }).ok).toBe(false);
    const result = normalizeUpdateMenuPromotion(selectedExisting, { applicable_scope: "all", applicable_items: [] });
    expect(result.ok && result.value.applicable_scope).toBe("all");
  });
});
