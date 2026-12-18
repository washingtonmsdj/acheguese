import { describe, expect, it } from "vitest";

import {
  filterFood,
  findPlaceBySlug,
  FOOD_HOODS,
  FOOD_PLACES,
  knownFoodHood,
  type FoodPlace,
} from "@/app/pages/nordeste/foodCatalog";
import { HOOD_LABELS } from "@/app/pages/nordeste/territoryContent";

const place = (id: number, hood: FoodPlace["hood"]): FoodPlace => ({
  ...FOOD_PLACES[0],
  id,
  name: `Lugar ${id}`,
  hood,
  hoodLabel: HOOD_LABELS[hood],
  haystack: "",
});

const noFilters = {
  q: "",
  kind: "",
  hood: "",
  onlyWhats: false,
  onlyInsta: false,
  onlyOpen: false,
  sort: "az" as const,
  origin: null,
};

describe("identidade de URL da gastronomia (bairro e slug)", () => {
  it("?bairro= resolve slug e rótulo em qualquer caixa/acento; desconhecido é null", () => {
    for (const hood of FOOD_HOODS) {
      expect(knownFoodHood(hood), hood).toBe(hood);
      expect(knownFoodHood(hood.toUpperCase()), hood).toBe(hood);
      expect(knownFoodHood(HOOD_LABELS[hood]), hood).toBe(hood);
      expect(knownFoodHood(`  ${HOOD_LABELS[hood].toUpperCase()}  `), hood).toBe(hood);
    }
    // Rótulo compartilhado à mão, sem hífen nem acento.
    expect(knownFoodHood("nordeste de amaralina")).toBe("nordeste-de-amaralina");
    expect(knownFoodHood("Chapada do Rio Vermelho")).toBe("chapada-do-rio-vermelho");
    // Bairro digitado na URL não é dado de lugar: desconhecido não vira "todos".
    expect(knownFoodHood("bairro que nao existe")).toBeNull();
    expect(knownFoodHood("")).toBeNull();
  });

  it("filtro por bairro casa variante do parâmetro e desconhecido não casa nada", () => {
    const places = [
      place(1, "nordeste-de-amaralina"),
      place(2, "santa-cruz"),
      place(3, "nordeste-de-amaralina"),
    ];
    const ids = (hood: string) =>
      filterFood(places, { ...noFilters, hood }).map((p) => p.id);
    expect(ids("nordeste-de-amaralina")).toEqual([1, 3]);
    expect(ids("NORDESTE-DE-AMARALINA")).toEqual([1, 3]);
    expect(ids("Nordeste de Amaralina")).toEqual([1, 3]);
    expect(ids("santa cruz")).toEqual([2]);
    // Desconhecido não é reinterpretado como "todos os bairros".
    expect(ids("bairro que nao existe")).toEqual([]);
    expect(ids("")).toEqual([1, 2, 3]);
  });

  it("slug do detalhe resolve em qualquer caixa; desconhecido segue null", () => {
    for (const p of FOOD_PLACES) {
      expect(findPlaceBySlug(p.slug)?.id).toBe(p.id);
      expect(findPlaceBySlug(p.slug.toUpperCase())?.id, p.slug).toBe(p.id);
    }
    expect(findPlaceBySlug("lugar-que-nao-existe")).toBeNull();
    expect(findPlaceBySlug("")).toBeNull();
    // Segmento reservado do motor nunca vira lugar, nem em caixa alta.
    expect(findPlaceBySlug("FAVORITOS")).toBeNull();
  });
});
