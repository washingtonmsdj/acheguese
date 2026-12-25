import { useEffect, useMemo, useState } from "react";

import { matchesSearchQuery } from "@/shared/utils/searchText";

import {
  orderableMenuCategories,
  type MenuItemWithRelations,
  type MenuWithCategories,
} from "../types";

export type GastronomyMenuViewMode = "list" | "grid";
export type GastronomyMenuSortMode =
  | "relevance"
  | "popular"
  | "price-asc"
  | "price-desc";
export type GastronomyPriceFilter =
  | "all"
  | "under-20"
  | "20-to-35"
  | "over-35";

const ALL_CATEGORY_ID = "__all__";
const EMPTY_MENU_ITEMS: MenuItemWithRelations[] = [];

function itemOrdersCount(item: MenuItemWithRelations) {
  if (
    !item.metadata ||
    typeof item.metadata !== "object" ||
    Array.isArray(item.metadata)
  ) {
    return 0;
  }

  const ordersCount = (item.metadata as Record<string, unknown>).orders_count;
  return typeof ordersCount === "number" ? ordersCount : 0;
}

function matchesPriceFilter(
  item: MenuItemWithRelations,
  filter: GastronomyPriceFilter,
) {
  if (filter === "under-20") return item.base_price < 20;
  if (filter === "20-to-35") {
    return item.base_price >= 20 && item.base_price <= 35;
  }
  if (filter === "over-35") return item.base_price > 35;
  return true;
}

function sortMenuItems(
  items: MenuItemWithRelations[],
  sortMode: GastronomyMenuSortMode,
) {
  return [...items].sort((first, second) => {
    if (sortMode === "popular") {
      return itemOrdersCount(second) - itemOrdersCount(first);
    }
    if (sortMode === "price-asc") return first.base_price - second.base_price;
    if (sortMode === "price-desc") return second.base_price - first.base_price;
    return first.display_order - second.display_order;
  });
}

export function useGastronomyDetailMenu(menu: MenuWithCategories | null) {
  const [activeCategory, setActiveCategory] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const [priceFilter, setPriceFilter] =
    useState<GastronomyPriceFilter>("all");
  const [sortMode, setSortMode] =
    useState<GastronomyMenuSortMode>("relevance");
  const [viewMode, setViewMode] =
    useState<GastronomyMenuViewMode>("list");

  const sortedCategories = useMemo(
    () =>
      // Categoria inativa/desconhecida nao aparece nem vende.
      orderableMenuCategories(menu).sort(
        (a, b) => a.display_order - b.display_order,
      ),
    [menu],
  );

  const allMenuItems = useMemo(
    () =>
      sortedCategories.flatMap((category) =>
        [...(category.items ?? [])].sort(
          (a, b) => a.display_order - b.display_order,
        ),
      ),
    [sortedCategories],
  );

  const categoriesWithAll = useMemo(() => {
    if (sortedCategories.length === 0) return sortedCategories;

    return [
      {
        ...sortedCategories[0],
        id: ALL_CATEGORY_ID,
        name: "Todas",
        display_order: -1,
        items: allMenuItems,
      },
      ...sortedCategories,
    ];
  }, [allMenuItems, sortedCategories]);

  const itemCounts = useMemo(
    () =>
      categoriesWithAll.reduce<Record<string, number>>((counts, category) => {
        counts[category.id] = category.items?.length ?? 0;
        return counts;
      }, {}),
    [categoriesWithAll],
  );

  useEffect(() => {
    if (categoriesWithAll.length === 0) {
      if (activeCategory !== null) setActiveCategory(null);
      return;
    }

    const activeCategoryStillExists = categoriesWithAll.some(
      (category) => category.id === activeCategory,
    );
    if (!activeCategory || !activeCategoryStillExists) {
      setActiveCategory(categoriesWithAll[0].id);
    }
  }, [categoriesWithAll, activeCategory]);

  const activeCategoryData = categoriesWithAll.find(
    (category) => category.id === activeCategory,
  );
  const activeItems = activeCategoryData?.items ?? EMPTY_MENU_ITEMS;

  const filterAndSortItems = (items: MenuItemWithRelations[]) => {
    const filtered = items.filter((item) => {
      const searchableText = `${item.name} ${item.description ?? ""}`;
      return (
        matchesSearchQuery(searchableText, query) &&
        matchesPriceFilter(item, priceFilter)
      );
    });

    return sortMenuItems(filtered, sortMode);
  };

  const filteredItems = useMemo(
    () => filterAndSortItems(activeItems),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [activeItems, priceFilter, query, sortMode],
  );

  // Scrollspy: o detalhe renderiza TODAS as categorias com item em seções
  // empilhadas; a categoria ativa acompanha a rolagem em vez de trocar a
  // lista. Cada seção recebe os mesmos filtros/ordenação da busca atual.
  const menuSections = useMemo(
    () =>
      sortedCategories
        .filter((category) => (category.items?.length ?? 0) > 0)
        .map((category) => ({
          category,
          items: filterAndSortItems(category.items ?? EMPTY_MENU_ITEMS),
        })),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [sortedCategories, priceFilter, query, sortMode],
  );

  const totalFilteredCount = useMemo(
    () => menuSections.reduce((total, section) => total + section.items.length, 0),
    [menuSections],
  );

  // Trocar de categoria NÃO limpa mais a busca: com as seções empilhadas, o
  // scrollspy muda a categoria ativa durante a rolagem e limpar o filtro a
  // cada mudança apagaria a busca do usuário no meio da leitura.

  const clearFilters = () => {
    setQuery("");
    setPriceFilter("all");
    setSortMode("relevance");
  };

  return {
    activeCategory,
    setActiveCategory,
    activeCategoryData,
    categoriesWithAll,
    itemCounts,
    filteredItems,
    menuSections,
    totalFilteredCount,
    query,
    setQuery,
    priceFilter,
    setPriceFilter,
    sortMode,
    setSortMode,
    viewMode,
    setViewMode,
    clearFilters,
  };
}

export type GastronomyDetailMenuView = ReturnType<
  typeof useGastronomyDetailMenu
>;
