import { describe, expect, it } from "vitest";
import type { Business as CoreBusiness } from "@/core/business/types/Business";
import { getBusinessCategoryLabel } from "@/shared/taxonomy/businessCategories";
import {
  normalizeRealBusinessEntry,
  resolveHeroMarkerCategory,
} from "./presentation";

/**
 * Pipeline do mapa do hero da landing (onda 345A, residual da 344A):
 * useBusinessList -> normalizeRealBusinessEntry -> marcador.
 * `metadata.category` é slug de máquina (ícone do pin casa
 * `config.slug === metadata.category`) e fonte do rótulo do popup;
 * id cru/variante ("Saúde", "clinica", fallback "Outros") não casa
 * slug nenhum e o popup exibia o id interno sem acento.
 */
function heroEntry(category: string | undefined) {
  return normalizeRealBusinessEntry({
    id: "biz-1",
    name: "Loja",
    category,
    rating: 0,
    total_reviews: 0,
    address: { latitude: -12.97, longitude: -38.5 },
  } as CoreBusiness);
}

describe("categoria do marcador do hero da landing (onda 345A)", () => {
  it("id canônico segue slug e o rótulo público sai com acento", () => {
    const slug = resolveHeroMarkerCategory(heroEntry("saude").category);
    expect(slug).toBe("saude");
    expect(getBusinessCategoryLabel(slug as string)).toBe("Saúde");
  });

  it("variante com acento/caixa ou alias vira o slug canônico do pin", () => {
    for (const raw of ["Saúde", " SAUDE ", "clinica", "Clínicas"]) {
      expect(resolveHeroMarkerCategory(heroEntry(raw).category)).toBe(
        "saude",
      );
    }
    expect(resolveHeroMarkerCategory(heroEntry("restaurantes").category)).toBe(
      "restaurante",
    );
  });

  it("ausência não inventa categoria: mapper não afirma \"Outros\" e o pin omite", () => {
    for (const raw of [undefined, "", "   "]) {
      const entry = heroEntry(raw);
      expect(entry.category).toBe("");
      expect(resolveHeroMarkerCategory(entry.category)).toBeUndefined();
    }
  });

  it("categoria declarada desconhecida cai fail-closed em \"outros\", nunca id cru", () => {
    const slug = resolveHeroMarkerCategory(
      heroEntry("segmento-inventado").category,
    );
    expect(slug).toBe("outros");
    expect(getBusinessCategoryLabel(slug as string)).toBe("Outros");
    expect(resolveHeroMarkerCategory(heroEntry("outros").category)).toBe(
      "outros",
    );
  });
});
