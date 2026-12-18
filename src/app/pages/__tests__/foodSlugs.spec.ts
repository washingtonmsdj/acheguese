import { describe, expect, it } from "vitest";

import {
  assignFoodSlugs,
  findPlaceBySlug,
  FOOD_PLACES,
} from "@/app/pages/nordeste/foodCatalog";

describe("Gastronomia: slug é identidade única do lugar", () => {
  it("sufixo de desempate não colide com slug natural de outro lugar", () => {
    // "Pizza" duplicado ganha sufixo -<id>; "Pizza 5" já nasce "pizza-5".
    // Sem garantia de unicidade os dois dividem a URL e o detalhe
    // (cardápio/WhatsApp) resolve sempre para o primeiro.
    const slugs = assignFoodSlugs([
      { id: 5, name: "Pizza" },
      { id: 7, name: "Pizza" },
      { id: 9, name: "Pizza 5" },
    ]);
    expect(new Set(slugs).size).toBe(3);
    expect(slugs[0]).toBe("pizza-5");
    expect(slugs[1]).toBe("pizza-7");
  });

  it("segmento reservado com sufixo também não colide com slug natural", () => {
    const slugs = assignFoodSlugs([
      { id: 3, name: "Favoritos" },
      { id: 4, name: "Favoritos 3" },
    ]);
    expect(new Set(slugs).size).toBe(2);
    expect(slugs).not.toContain("favoritos");
  });

  it("nome sem letras/números não colide com lugar chamado como o fallback", () => {
    const slugs = assignFoodSlugs([
      { id: 5, name: "!!!" },
      { id: 6, name: "Lugar 5" },
    ]);
    expect(new Set(slugs).size).toBe(2);
  });

  it("catálogo real: slugs únicos e cada um resolve para o próprio lugar", () => {
    const slugs = FOOD_PLACES.map((p) => p.slug);
    expect(new Set(slugs).size).toBe(slugs.length);
    for (const place of FOOD_PLACES) {
      expect(findPlaceBySlug(place.slug)?.id).toBe(place.id);
    }
    // Atribuição sobre a base real reproduz os slugs atuais (link estável):
    // a garantia nova não renomeia nenhum lugar existente.
    const reassigned = assignFoodSlugs(
      [...FOOD_PLACES].sort((a, b) => a.id - b.id),
    );
    const byId = new Map(FOOD_PLACES.map((p) => [p.id, p.slug]));
    [...FOOD_PLACES]
      .sort((a, b) => a.id - b.id)
      .forEach((place, i) => expect(reassigned[i]).toBe(byId.get(place.id)));
  });
});
