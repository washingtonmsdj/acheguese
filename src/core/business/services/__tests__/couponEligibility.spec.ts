import { describe, expect, it } from "vitest";
import {
  applyCouponDiscount,
  isMenuPromotionDiscountValid,
  resolveCouponEligibility,
} from "../couponDiscount";

const NOW = new Date("2026-12-14T12:00:00.000Z");
const base = {
  is_active: true,
  codigo: "NORDESTE10",
  validade: "2026-12-31",
  desconto: "10",
  tipo: "porcentagem",
  usos: 3,
  max_usos: 100,
};

describe("resolveCouponEligibility (fail-closed)", () => {
  it("cupom valido e elegivel, inclusive sem validade/sem limite", () => {
    expect(resolveCouponEligibility(base, NOW)).toEqual({ eligible: true, reason: "ok" });
    expect(
      resolveCouponEligibility({ ...base, validade: null, max_usos: null }, NOW).eligible,
    ).toBe(true);
  });

  it("inativo, sem codigo, expirado e validade ilegivel reprovam com motivo", () => {
    expect(resolveCouponEligibility({ ...base, is_active: false }, NOW).reason).toBe("inactive");
    expect(resolveCouponEligibility({ ...base, is_active: null }, NOW).reason).toBe("inactive");
    expect(resolveCouponEligibility({ ...base, codigo: "  " }, NOW).reason).toBe("missing-code");
    expect(resolveCouponEligibility({ ...base, validade: "2026-12-13" }, NOW).reason).toBe("expired");
    expect(resolveCouponEligibility({ ...base, validade: "amanha" }, NOW).reason).toBe("invalid-validade");
    // Data somente vale ate o fim do dia: no proprio dia ainda e elegivel.
    expect(resolveCouponEligibility({ ...base, validade: "2026-12-14" }, NOW).eligible).toBe(true);
  });

  it("esgotado, contagem invalida e desconto invalido reprovam", () => {
    expect(resolveCouponEligibility({ ...base, usos: 100 }, NOW).reason).toBe("exhausted");
    expect(resolveCouponEligibility({ ...base, usos: -1 }, NOW).reason).toBe("invalid-count");
    expect(resolveCouponEligibility({ ...base, max_usos: 2.5 }, NOW).reason).toBe("invalid-count");
    expect(resolveCouponEligibility({ ...base, desconto: "150" }, NOW).reason).toBe("invalid-discount");
    expect(resolveCouponEligibility({ ...base, desconto: "abc", tipo: "valor" }, NOW).reason).toBe("invalid-discount");
  });
});

describe("applyCouponDiscount", () => {
  it("porcentagem arredonda ao centavo; valor fixo limita ao subtotal", () => {
    expect(applyCouponDiscount(33.33, base, NOW)).toMatchObject({
      eligible: true, discountAmount: 3.33, total: 30,
    });
    expect(
      applyCouponDiscount(15, { ...base, tipo: "valor", desconto: "R$ 20" }, NOW),
    ).toMatchObject({ eligible: true, discountAmount: 15, total: 0 });
  });

  it("brinde e elegivel sem efeito monetario inventado", () => {
    expect(
      applyCouponDiscount(50, { ...base, tipo: "brinde", desconto: "sobremesa" }, NOW),
    ).toMatchObject({ eligible: true, discountAmount: 0, total: 50 });
  });

  it("inelegivel e subtotal invalido nunca geram desconto nem total negativo", () => {
    expect(applyCouponDiscount(50, { ...base, is_active: false }, NOW)).toMatchObject({
      eligible: false, reason: "inactive", discountAmount: 0, total: 50,
    });
    expect(applyCouponDiscount(-1, base, NOW).reason).toBe("invalid-subtotal");
    expect(applyCouponDiscount(Number.NaN, base, NOW).reason).toBe("invalid-subtotal");
    expect(applyCouponDiscount(10.999, base, NOW).reason).toBe("invalid-subtotal");
  });
});

describe("isMenuPromotionDiscountValid", () => {
  it("dominios por tipo, desconhecido reprova", () => {
    expect(isMenuPromotionDiscountValid("percentage", 10)).toBe(true);
    expect(isMenuPromotionDiscountValid("percentage", 150)).toBe(false);
    expect(isMenuPromotionDiscountValid("fixed_amount", 20.5)).toBe(true);
    expect(isMenuPromotionDiscountValid("fixed_amount", -5)).toBe(false);
    expect(isMenuPromotionDiscountValid("buy_x_get_y", 2)).toBe(true);
    expect(isMenuPromotionDiscountValid("buy_x_get_y", 1)).toBe(false);
    expect(isMenuPromotionDiscountValid("outro", 10)).toBe(false);
    expect(isMenuPromotionDiscountValid("percentage", Number.NaN)).toBe(false);
  });
});
