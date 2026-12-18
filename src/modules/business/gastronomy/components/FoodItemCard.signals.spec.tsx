import { render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it } from "vitest";

import type { PublicGastronomyFoodItem } from "../types";
import { FoodItemCard } from "./FoodItemCard";

const baseItem: PublicGastronomyFoodItem = {
  id: "item-1",
  business_data_id: "biz-1",
  business_profile_id: "profile-1",
  menu_id: "menu-1",
  category_id: "cat-1",
  name: "Açaí 500ml",
  description: "Com granola",
  price: 25,
  category: "Açaí",
  tags: [],
  business_name: "Casa Verde",
  business_slug: "casa-verde",
  business_cuisine: "Açaí",
  business_rating: 0,
  business_neighborhood: "Pituba",
  business_geographic_path: "/br/ba/salvador/pituba",
  business_is_open: true,
  business_delivery_enabled: true,
  business_takeout_enabled: true,
  is_featured: false,
  is_promotion: false,
  is_vegetarian: false,
  is_vegan: false,
  is_spicy: false,
  is_gluten_free: false,
  orders_count: 0,
  provenance_verdict: "nao_verificado",
};

function renderCard(
  overrides: Partial<PublicGastronomyFoodItem> = {},
  variant: "card" | "compact" = "card",
) {
  return render(
    <MemoryRouter>
      <FoodItemCard item={{ ...baseItem, ...overrides }} variant={variant} />
    </MemoryRouter>,
  );
}

describe("FoodItemCard — sinais da vitrine sem invenção", () => {
  it("loja sem avaliação (rating 0) não exibe estrela 0.0 no card", () => {
    const { container } = renderCard();
    expect(container.textContent).not.toContain("0.0");
  });

  it("loja sem avaliação (rating 0) não exibe estrela 0.0 no compacto", () => {
    const { container } = renderCard({}, "compact");
    expect(container.textContent).not.toContain("0.0");
  });

  it("rating inválido (NaN) não vaza para a vitrine", () => {
    const { container } = renderCard({ business_rating: Number.NaN });
    expect(container.textContent).not.toContain("NaN");
  });

  it("rating real continua exibido", () => {
    renderCard({ business_rating: 4.7 });
    expect(screen.getByText("4.7")).toBeTruthy();
  });

  it("tempo de entrega sem teto não vira '30-undefined min'", () => {
    const { container } = renderCard({ business_delivery_time_min: 30 });
    expect(container.textContent).not.toContain("undefined");
    expect(container.textContent).not.toContain("30-");
  });

  it("faixa de entrega completa continua exibida", () => {
    const { container } = renderCard({
      business_delivery_time_min: 30,
      business_delivery_time_max: 45,
    });
    expect(container.textContent).toContain("30-45 min");
  });

  it("taxa de entrega inválida não é exibida como valor", () => {
    const { container } = renderCard({ business_delivery_fee: Number.NaN });
    expect(container.textContent).not.toContain("NaN");
  });
});
