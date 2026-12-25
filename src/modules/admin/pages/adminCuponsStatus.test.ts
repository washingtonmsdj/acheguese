import { describe, expect, it } from "vitest";
import type { CouponData } from "@/core/admin";
import {
  formatCouponValidade,
  resolveAdminCouponStatus,
} from "./adminCuponsStatus";

// Onda 286: o badge do painel era so a flag is_active — cupom
// vencido/esgotado/invalido aparecia "Ativo" verde, validade
// ilegivel virava "Invalid Date" e validade NULL virava "-".

const now = new Date("2026-12-18T12:00:00.000Z");

function coupon(overrides: Partial<CouponData>): CouponData {
  return {
    id: "coupon-1",
    codigo: "BEMVINDO10",
    titulo: "Boas-vindas",
    desconto: "10",
    tipo: "porcentagem",
    tipo_desconto: "porcentagem",
    max_usos: 100,
    usos: 2,
    usos_count: 2,
    is_active: true,
    validade: null,
    invalid_data: false,
    ...overrides,
  };
}

describe("resolveAdminCouponStatus (onda 286)", () => {
  it("ativo elegivel e Ativo; flag desligada e Inativo", () => {
    expect(resolveAdminCouponStatus(coupon({}), now).label).toBe("Ativo");
    expect(
      resolveAdminCouponStatus(coupon({ is_active: false }), now).label,
    ).toBe("Inativo");
  });

  it("vencido com flag ligada nao e Ativo", () => {
    const status = resolveAdminCouponStatus(
      coupon({ validade: "2026-12-01T00:00:00.000Z" }),
      now,
    );
    expect(status).toEqual({ label: "Vencido", tone: "blocked" });
  });

  it("esgotado e desconto invalido nao sao Ativo", () => {
    expect(
      resolveAdminCouponStatus(coupon({ usos: 100, usos_count: 100 }), now)
        .label,
    ).toBe("Esgotado");
    expect(
      resolveAdminCouponStatus(coupon({ desconto: "150" }), now).label,
    ).toBe("Inválido");
    expect(
      resolveAdminCouponStatus(coupon({ validade: "lixo" }), now).label,
    ).toBe("Inválido");
  });

  it("linha suja saneada nao volta a parecer saudavel", () => {
    expect(
      resolveAdminCouponStatus(coupon({ invalid_data: true }), now).label,
    ).toBe("Inválido");
  });
});

describe("formatCouponValidade (onda 286)", () => {
  it("NULL e sem validade; ilegivel e invalida, nunca Invalid Date", () => {
    expect(formatCouponValidade(null)).toBe("Sem validade");
    expect(formatCouponValidade(undefined)).toBe("Sem validade");
    expect(formatCouponValidade("lixo")).toBe("Validade inválida");
    expect(formatCouponValidade("2026-02-30")).toBe("Validade inválida");
  });

  it("data somente exibe o proprio dia, sem deslocar pelo fuso", () => {
    expect(formatCouponValidade("2026-12-18")).toBe("18/12/2026");
  });
});
