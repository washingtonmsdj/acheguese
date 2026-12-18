import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";

import { render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it } from "vitest";

import { FoodItemCard } from "../components/FoodItemCard";
import type { PublicGastronomyFoodItem } from "../types";

const item = (business_rating: number): PublicGastronomyFoodItem => ({
  id: "item-1",
  business_data_id: "bd-1",
  business_profile_id: "bp-1",
  menu_id: "menu-1",
  category_id: "cat-1",
  name: "Moqueca",
  description: "Peixe com leite de coco",
  price: 49.9,
  category: "Pratos",
  tags: [],
  business_name: "Casa Nova",
  business_slug: "casa-nova",
  business_cuisine: "baiana",
  business_rating,
  business_neighborhood: "Rio Vermelho",
  business_geographic_path: "/ba/salvador",
  business_is_open: true,
  business_delivery_enabled: false,
  business_takeout_enabled: true,
  is_featured: false,
  is_promotion: false,
  is_vegetarian: false,
  is_vegan: false,
  is_spicy: false,
  is_gluten_free: false,
  orders_count: 0,
  provenance_verdict: "fonte-unica",
});

const renderCard = (rating: number, variant: "card" | "compact") =>
  render(
    <MemoryRouter>
      <FoodItemCard item={item(rating)} variant={variant} />
    </MemoryRouter>,
  );

/**
 * Onda 288A — vitrine honesta:
 * - rating 0 (loja sem avaliações) não vira estrela "0.0" nos 2 variants;
 * - nota real segue exibida; valor inválido/fora da faixa é omitido,
 *   sem inventar "sem avaliações" (erro != vazio);
 * - SearchBar da landing era órfão (busca real é o CanonicalHero):
 *   apagado, sem export legado (SSOT).
 */
describe("FoodItemCard — rating honesto (onda 288)", () => {
  it.each(["card", "compact"] as const)(
    "%s: rating 0 mostra 'Sem avaliações', nunca 0.0",
    (variant) => {
      renderCard(0, variant);
      expect(screen.getByText("Sem avaliações")).toBeInTheDocument();
      expect(screen.queryByText("0.0")).not.toBeInTheDocument();
    },
  );

  it.each(["card", "compact"] as const)(
    "%s: nota real segue exibida com uma casa",
    (variant) => {
      renderCard(4.84, variant);
      expect(screen.getByText("4.8")).toBeInTheDocument();
      expect(screen.queryByText("Sem avaliações")).not.toBeInTheDocument();
    },
  );

  it.each([Number.NaN, -1, 9])(
    "rating inválido (%s) é omitido, sem selo inventado",
    (rating) => {
      renderCard(rating, "card");
      expect(screen.queryByText("Sem avaliações")).not.toBeInTheDocument();
      expect(screen.queryByText(/^-?\d\.\d$/)).not.toBeInTheDocument();
    },
  );

  it("SearchBar órfão apagado; busca da landing segue no CanonicalHero (SSOT)", () => {
    const base = "src/modules/business/gastronomy";
    expect(
      existsSync(resolve(process.cwd(), `${base}/pages/landing/components/SearchBar.tsx`)),
    ).toBe(false);
    const index = readFileSync(
      resolve(process.cwd(), `${base}/pages/landing/components/index.ts`),
      "utf8",
    );
    expect(index).not.toContain("SearchBar");
    const landing = readFileSync(
      resolve(process.cwd(), `${base}/pages/GastronomyLandingPage.tsx`),
      "utf8",
    );
    expect(landing).not.toContain("SearchBar");
    expect(landing).toContain("searchQuery");
  });
});
