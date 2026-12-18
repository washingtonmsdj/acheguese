import { describe, expect, it } from "vitest";
import type { Business as CoreBusiness } from "@/core/business/types/Business";
import { applyBusinessFilterSet } from "./businessHelpers";
import { normalizeRealBusinessEntry } from "./presentation";

function coreBusiness(overrides: Partial<CoreBusiness> = {}): CoreBusiness {
  return {
    id: "b1",
    profile_id: "p1",
    name: "Loja",
    description: "",
    category: "outros" as CoreBusiness["category"],
    location_id: null,
    tem_delivery: false,
    aceita_cartao: false,
    aceita_pix: false,
    status: "active",
    rating: 0,
    total_reviews: 0,
    is_premium: false,
    is_verified: false,
    can_post_vagas: false,
    formas_pagamento: [],
    especialidades: [],
    facilidades: [],
    modos_atendimento: [],
    created_at: "2026-01-01T00:00:00.000Z",
    updated_at: "2026-01-01T00:00:00.000Z",
    ...overrides,
  };
}

describe("tags/filtros da landing pelo SSOT (onda 326A)", () => {
  it("texto negado não vira tag nem passa no filtro de entrega", () => {
    const entry = normalizeRealBusinessEntry(
      coreBusiness({
        modos_atendimento: ["sem delivery", "não faz entrega a domicílio"],
        formas_pagamento: ["sem pix"],
        facilidades: ["sem estacionamento"],
        whatsapp: "não tem",
      }),
    );
    expect(entry.tags).toEqual([]);
    expect(entry.whatsapp).toBe("");
    expect(applyBusinessFilterSet([entry], ["delivery"])).toEqual([]);
    expect(applyBusinessFilterSet([entry], ["whatsapp"])).toEqual([]);
  });

  it("domicílio (profissional vai ao cliente) não é entrega de mercadoria", () => {
    const entry = normalizeRealBusinessEntry(
      coreBusiness({ modos_atendimento: ["domicilio"] }),
    );
    expect(entry.tags).not.toContain("Entrega");
    expect(applyBusinessFilterSet([entry], ["delivery"])).toEqual([]);
  });

  it("id/rótulo canônicos e flags do modelo provam tag e filtro", () => {
    const byLabel = normalizeRealBusinessEntry(
      coreBusiness({
        modos_atendimento: ["Delivery"],
        formas_pagamento: ["PIX"],
        facilidades: ["Estacionamento"],
        whatsapp: "(71) 99999-0000",
      }),
    );
    // Corte de exibição de 3 tags preservado; estacionamento provado à parte.
    expect(byLabel.tags).toEqual(["WhatsApp", "Entrega", "Pix"]);
    const parking = normalizeRealBusinessEntry(
      coreBusiness({ facilidades: ["Estacionamento"] }),
    );
    expect(parking.tags).toEqual(["Estacionamento"]);
    expect(applyBusinessFilterSet([byLabel], ["delivery", "whatsapp"])).toEqual([
      byLabel,
    ]);

    const byFlags = normalizeRealBusinessEntry(
      coreBusiness({ tem_delivery: true, aceita_pix: true }),
    );
    expect(byFlags.tags).toEqual(expect.arrayContaining(["Entrega", "Pix"]));
    expect(applyBusinessFilterSet([byFlags], ["delivery"])).toEqual([byFlags]);
  });

  it("agendamento só com declaração exata, nunca substring negada", () => {
    const negated = normalizeRealBusinessEntry(
      coreBusiness({ modos_atendimento: ["sem agendamento"] }),
    );
    expect(negated.tags).not.toContain("Agendamento");
    const declared = normalizeRealBusinessEntry(
      coreBusiness({ modos_atendimento: ["Agendamento"] }),
    );
    expect(declared.tags).toContain("Agendamento");
  });

  it("recomendadas exige contagem provada (NaN/Infinity não passam)", () => {
    const base = normalizeRealBusinessEntry(coreBusiness());
    const nan = { ...base, id: "nan", neighborRecs: Number.NaN };
    const inf = { ...base, id: "inf", neighborRecs: Number.POSITIVE_INFINITY };
    const proven = { ...base, id: "ok", neighborRecs: 2 };
    expect(
      applyBusinessFilterSet([nan, inf, proven], ["recommended"]).map((b) => b.id),
    ).toEqual(["ok"]);
  });
});
