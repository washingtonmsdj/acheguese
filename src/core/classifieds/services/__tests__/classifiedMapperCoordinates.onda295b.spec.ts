import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  mapToClassificadoList,
  mapToClassificadoWithVendedor,
} from "../classifieds.mappers";
import type { ClassifiedData } from "../types";

// Onda 295B — o mapper SSOT descartava latitude/longitude,
// location_id, seller_id e updated_at (declarados em
// ClassificadoWithVendedor): o botão "ver no mapa" do card nunca
// aparecia mesmo com coordenadas gravadas. useSellerAds mantinha
// cópia inline do mapper com o mesmo descarte. Coordenada só
// atravessa como par provado; 0 é válido, metade/NaN/fora do
// intervalo é ausência declarada (null), nunca ponto inventado.

function makeData(overrides: Partial<ClassifiedData> = {}): ClassifiedData {
  return {
    id: "ad-1",
    title: "Bicicleta",
    description: "Usada",
    price: 500,
    category: "esporte",
    condition: "usado",
    photos: [],
    seller_id: "seller-1",
    seller_name: "Ana",
    seller_avatar: undefined,
    slug: "bicicleta",
    public_id: "pub-1",
    location_id: "loc-1",
    territory: {
      id: "loc-1",
      name: "Pituba",
      slug: "pituba",
      type: "district",
      parent_id: "city-1",
      geographic_path: "brasil/bahia/salvador/pituba",
    },
    status: "active",
    is_active: true,
    is_featured: false,
    latitude: -13.0,
    longitude: -38.5,
    created_at: "2026-12-01T00:00:00Z",
    updated_at: "2026-12-10T00:00:00Z",
    ...overrides,
  };
}

describe("classified mapper coordinates (onda 295B)", () => {
  it("preserva coordenadas e ids declarados no contrato", () => {
    const mapped = mapToClassificadoWithVendedor(makeData());
    expect(mapped.latitude).toBe(-13.0);
    expect(mapped.longitude).toBe(-38.5);
    expect(mapped.location_id).toBe("loc-1");
    expect(mapped.seller_id).toBe("seller-1");
    expect(mapped.updated_at).toBe("2026-12-10T00:00:00Z");
  });

  it("0,0 é coordenada válida, não ausência", () => {
    const mapped = mapToClassificadoWithVendedor(
      makeData({ latitude: 0, longitude: 0 }),
    );
    expect(mapped.latitude).toBe(0);
    expect(mapped.longitude).toBe(0);
  });

  it("metade do par vira ausência declarada nos dois eixos", () => {
    for (const overrides of [
      { latitude: -13.0, longitude: null },
      { latitude: null, longitude: -38.5 },
      { latitude: null, longitude: null },
    ]) {
      const mapped = mapToClassificadoWithVendedor(makeData(overrides));
      expect(mapped.latitude).toBeNull();
      expect(mapped.longitude).toBeNull();
    }
  });

  it("NaN e fora do intervalo geográfico não viram ponto no mapa", () => {
    for (const overrides of [
      { latitude: Number.NaN, longitude: -38.5 },
      { latitude: -13.0, longitude: Number.POSITIVE_INFINITY },
      { latitude: 91, longitude: -38.5 },
      { latitude: -13.0, longitude: -181 },
    ]) {
      const mapped = mapToClassificadoWithVendedor(makeData(overrides));
      expect(mapped.latitude).toBeNull();
      expect(mapped.longitude).toBeNull();
    }
  });

  it("lista usa o mesmo mapper (status real preservado)", () => {
    const [mapped] = mapToClassificadoList([
      makeData({ status: "sold", is_active: true }),
    ]);
    expect(mapped.status).toBe("sold");
    expect(mapped.latitude).toBe(-13.0);
  });

  it("fiação: useSellerAds sem cópia inline e card aceita 0", () => {
    const sellerAds = readFileSync(
      "src/modules/classifieds/hooks/useSellerAds.ts",
      "utf8",
    );
    expect(sellerAds).toContain("mapToClassificadoList");
    expect(sellerAds).not.toContain('item.is_active ? "active"');

    const card = readFileSync(
      "src/modules/classifieds/components/ClassificadoCard.tsx",
      "utf8",
    );
    expect(card).toContain("Number.isFinite(classificado.latitude)");
    expect(card).toContain("Number.isFinite(classificado.longitude)");
    expect(card).not.toContain(
      "classificado.latitude && classificado.longitude",
    );
  });
});
