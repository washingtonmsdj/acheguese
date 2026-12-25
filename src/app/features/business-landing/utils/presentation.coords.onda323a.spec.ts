import { describe, expect, it } from "vitest";
import type { Business as CoreBusiness } from "@/core/business/types/Business";
import { normalizeRealBusinessEntry } from "./presentation";

function coreBusiness(patch: Partial<CoreBusiness>): CoreBusiness {
  return {
    id: "biz-1",
    profile_id: "profile-1",
    name: "Loja",
    description: "",
    category: "Outros" as CoreBusiness["category"],
    location_id: null,
    tem_delivery: false,
    aceita_cartao: false,
    aceita_pix: false,
    status: "active",
    rating: 0,
    total_reviews: 0,
    total_products: 0,
    is_premium: false,
    is_verified: false,
    can_post_vagas: false,
    ...patch,
  };
}

const SALVADOR = { latitude: -12.982, longitude: -38.51 };
const TERRITORY = {
  name: "Bairro",
  full_name: "Bairro",
  canonical_lat: -12.99,
  canonical_lng: -38.52,
};

describe("normalizeRealBusinessEntry coords fail-closed (onda 323A)", () => {
  it("par válido do endereço é preservado", () => {
    expect(normalizeRealBusinessEntry(coreBusiness({ address: SALVADOR })).coords).toEqual({
      lat: -12.982,
      lng: -38.51,
    });
  });

  it("coordenada impossível (999) não vira pino: cai para o par do território", () => {
    const entry = normalizeRealBusinessEntry(
      coreBusiness({
        address: { latitude: 999, longitude: -38.51 },
        location: TERRITORY,
      }),
    );
    expect(entry.coords).toEqual({ lat: -12.99, lng: -38.52 });
  });

  it("sem fonte válida, coords é o sentinela (0,0) que o mapa filtra — nunca meio-par inventado", () => {
    // Só latitude do endereço: antes lng virava 0 e o pino ia para o Atlântico.
    expect(
      normalizeRealBusinessEntry(coreBusiness({ address: { latitude: -12.982 } })).coords,
    ).toEqual({ lat: 0, lng: 0 });
    expect(
      normalizeRealBusinessEntry(
        coreBusiness({ address: { latitude: Number.NaN, longitude: -38.51 } }),
      ).coords,
    ).toEqual({ lat: 0, lng: 0 });
    expect(normalizeRealBusinessEntry(coreBusiness({})).coords).toEqual({ lat: 0, lng: 0 });
  });

  it("não mistura eixos de fontes distintas (lat do endereço + lng do território)", () => {
    const entry = normalizeRealBusinessEntry(
      coreBusiness({
        address: { latitude: -12.982 },
        location: TERRITORY,
      }),
    );
    expect(entry.coords).toEqual({ lat: -12.99, lng: -38.52 });
  });

  it("par (0,0) gravado não é localização provada; um eixo zero sozinho é lugar real", () => {
    expect(
      normalizeRealBusinessEntry(
        coreBusiness({ address: { latitude: 0, longitude: 0 }, location: TERRITORY }),
      ).coords,
    ).toEqual({ lat: -12.99, lng: -38.52 });
    expect(
      normalizeRealBusinessEntry(
        coreBusiness({ address: { latitude: 0, longitude: -38.51 } }),
      ).coords,
    ).toEqual({ lat: 0, lng: -38.51 });
  });
});
