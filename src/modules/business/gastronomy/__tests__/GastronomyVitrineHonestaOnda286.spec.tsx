import { fireEvent, render, renderHook, screen } from "@testing-library/react";
import { beforeAll, describe, expect, it, vi } from "vitest";
import { BusinessListSection } from "../pages/landing/components/BusinessListSection";
import {
  useBusinessSectionItems,
  useFoodSectionItems,
} from "../pages/landing/hooks/useSectionItems";
import type {
  GastronomyBusiness,
  PublicGastronomyFoodItem,
} from "../types";

function food(
  id: string,
  orders_count: number,
  business_rating: number,
): PublicGastronomyFoodItem {
  return { id, orders_count, business_rating } as PublicGastronomyFoodItem;
}

function business(
  id: string,
  rating: number,
  is_premium = false,
): GastronomyBusiness {
  return {
    business_data_id: id,
    rating,
    is_premium,
  } as GastronomyBusiness;
}

describe("vitrine gastronomia honesta (onda 286A)", () => {
  beforeAll(() => {
    vi.stubGlobal(
      "IntersectionObserver",
      class {
        observe() {}
        unobserve() {}
        disconnect() {}
      },
    );
  });

  it("sem volume/avaliacao provados, secoes de ranking ficam vazias", () => {
    const { result } = renderHook(() =>
      useFoodSectionItems({
        foodCatalog: [food("a", 0, 0), food("b", Number.NaN, Number.NaN)],
      }),
    );
    expect(result.current.mostOrdered).toEqual([]);
    expect(result.current.topRated).toEqual([]);
  });

  it("com sinal real, ranking ordena e exclui quem nao tem sinal", () => {
    const { result } = renderHook(() =>
      useFoodSectionItems({
        foodCatalog: [food("a", 3, 4.2), food("b", 9, 0), food("c", 0, 4.9)],
      }),
    );
    expect(result.current.mostOrdered.map((item) => item.id)).toEqual([
      "b",
      "a",
    ]);
    expect(result.current.topRated.map((item) => item.id)).toEqual([
      "c",
      "a",
    ]);
  });

  it("topRated de restaurantes exclui rating 0/desconhecido", () => {
    const { result } = renderHook(() =>
      useBusinessSectionItems({
        businesses: [business("a", 0), business("b", 4.8)],
        distanceMap: new Map(),
      }),
    );
    expect(
      result.current.topRated.map((item) => item.business_data_id),
    ).toEqual(["b"]);
  });

  it("contagem com pagina seguinte e N+, nao total afirmado; chips preco/aberto removem", () => {
    const onRemovePriceFilter = vi.fn();
    const onRemoveOpenNowFilter = vi.fn();
    render(
      <BusinessListSection
        businesses={[]}
        displayLayout="grid"
        distanceMap={new Map()}
        totalCount={12}
        subtitle="Exibindo restaurantes com filtros ativos"
        isLoading={false}
        canLoadMore
        isFetchingMore={false}
        hasActiveFilters
        searchQuery=""
        onLoadMore={vi.fn()}
        onClearFilters={vi.fn()}
        onRemoveSearchQuery={vi.fn()}
        onRemoveCuisineFilter={vi.fn()}
        hasMore
        priceRange="$$"
        isOpenNow
        onRemovePriceFilter={onRemovePriceFilter}
        onRemoveOpenNowFilter={onRemoveOpenNowFilter}
      />,
    );

    expect(screen.getByText("12+ restaurantes")).toBeTruthy();
    expect(screen.getByText(/Preço: \$\$/)).toBeTruthy();
    expect(screen.getByText("Aberto agora")).toBeTruthy();

    fireEvent.click(screen.getByLabelText("Remover filtro de preco"));
    fireEvent.click(screen.getByLabelText("Remover filtro aberto agora"));
    expect(onRemovePriceFilter).toHaveBeenCalledTimes(1);
    expect(onRemoveOpenNowFilter).toHaveBeenCalledTimes(1);
  });

  it("sem pagina seguinte, contagem exata no singular", () => {
    render(
      <BusinessListSection
        businesses={[]}
        displayLayout="grid"
        distanceMap={new Map()}
        totalCount={1}
        subtitle="Catalogo"
        isLoading={false}
        canLoadMore={false}
        isFetchingMore={false}
        hasActiveFilters={false}
        searchQuery=""
        onLoadMore={vi.fn()}
        onClearFilters={vi.fn()}
        onRemoveSearchQuery={vi.fn()}
        onRemoveCuisineFilter={vi.fn()}
      />,
    );
    expect(screen.getByText("1 restaurante")).toBeTruthy();
  });
});
