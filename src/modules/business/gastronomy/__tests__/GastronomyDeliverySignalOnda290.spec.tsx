import { render, renderHook, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it } from "vitest";

import { FoodItemCard } from "../components/FoodItemCard";
import { GastronomyCard } from "../components/GastronomyCard";
import { useGastronomyBusinessSort } from "../hooks/useGastronomyBusinessSort";
import type { GastronomyBusiness, PublicGastronomyFoodItem } from "../types";

const business = (
  id: string,
  profile: Partial<GastronomyBusiness["gastronomy_profile"]>,
  rating = 4,
): GastronomyBusiness =>
  ({
    id,
    business_data_id: id,
    name: `Loja ${id}`,
    slug: id,
    geographic_path: "/ba/salvador",
    rating,
    total_reviews: 3,
    is_premium: false,
    is_verified: false,
    horario_funcionamento: undefined,
    location: { name: "Centro" },
    gastronomy_profile: {
      cuisine_type: "baiana",
      price_range: "$$",
      delivery_enabled: true,
      takeout_enabled: true,
      ...profile,
    },
  }) as unknown as GastronomyBusiness;

const foodItem = (
  profile: Partial<PublicGastronomyFoodItem>,
): PublicGastronomyFoodItem =>
  ({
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
    business_rating: 4.5,
    business_neighborhood: "Rio Vermelho",
    business_geographic_path: "/ba/salvador",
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
    provenance_verdict: "fonte-unica",
    ...profile,
  }) as PublicGastronomyFoodItem;

/**
 * Onda 290A — sinal de entrega honesto na vitrine:
 * tempo/taxa residuais de perfil somente-retirada (delivery_enabled=false)
 * nao sao exibidos no card nem rankeiam em "Mais rapido"/"Menor taxa";
 * faixa incompleta nao vira "30-undefined min".
 */
describe("vitrine gastronomia — sinal de entrega (onda 290)", () => {
  it.each(["grid", "list"] as const)(
    "%s: sem delivery, tempo residual nao promete entrega",
    (variant) => {
      render(
        <MemoryRouter>
          <GastronomyCard
            variant={variant}
            business={business("retirada", {
              delivery_enabled: false,
              delivery_time_min: 30,
              delivery_time_max: 40,
              delivery_fee: 0,
            })}
          />
        </MemoryRouter>,
      );
      expect(screen.queryByText("30-40 min")).not.toBeInTheDocument();
      expect(screen.queryByText(/Entrega grátis|Grátis/)).not.toBeInTheDocument();
    },
  );

  it("com delivery, tempo real segue exibido; faixa invertida vira so o minimo", () => {
    render(
      <MemoryRouter>
        <GastronomyCard
          business={business("entrega", {
            delivery_enabled: true,
            delivery_time_min: 30,
            delivery_time_max: 20,
          })}
        />
      </MemoryRouter>,
    );
    expect(screen.getByText("30 min")).toBeInTheDocument();
    expect(screen.queryByText("30-20 min")).not.toBeInTheDocument();
  });

  it("FoodItemCard: sem teto da faixa, exibe so o minimo (nunca undefined)", () => {
    render(
      <MemoryRouter>
        <FoodItemCard item={foodItem({ business_delivery_time_min: 30 })} />
      </MemoryRouter>,
    );
    expect(screen.getByText("30 min")).toBeInTheDocument();
    expect(screen.queryByText(/undefined/)).not.toBeInTheDocument();
  });

  it.each(["delivery_time", "delivery_fee"] as const)(
    "%s: somente-retirada e desconhecido vao para o fim; taxa 0 real vence",
    (sortBy) => {
      const businesses = [
        business("retirada", {
          delivery_enabled: false,
          delivery_time_min: 5,
          delivery_fee: 0,
        }),
        business("desconhecido", { delivery_enabled: true }),
        business("entrega-cara", {
          delivery_enabled: true,
          delivery_time_min: 50,
          delivery_fee: 9,
        }),
        business("entrega-gratis", {
          delivery_enabled: true,
          delivery_time_min: 40,
          delivery_fee: 0,
        }),
      ];
      const { result } = renderHook(() =>
        useGastronomyBusinessSort({
          businesses,
          sortBy,
          distanceReferenceCoords: null,
        }),
      );
      const ids = result.current.sortedBusinesses.map((b) => b.business_data_id);
      expect(ids.slice(0, 2)).toEqual(["entrega-gratis", "entrega-cara"]);
      expect(ids.slice(2).sort()).toEqual(["desconhecido", "retirada"]);
    },
  );
});
