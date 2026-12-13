import { useEffect, useRef } from "react";
import { Grid2X2, List as ListIcon, Search, UtensilsCrossed } from "lucide-react";

import { Input } from "@/shared/components/ui/input";
import { cn } from "@/shared/utils/cn";

import { MenuItemCard } from "../components";
import type { MenuItemWithRelations } from "../types";
import type { GastronomyDetailMenuView } from "./useGastronomyDetailMenu";
import {
  MENU_SCROLLSPY_ACTIVATION_OFFSET,
  MENU_SECTION_SCROLL_MARGIN_CLASS,
  menuCategorySectionId,
  pickScrollspyActiveId,
} from "./scrollspy";

const selectClass =
  "h-11 w-full min-w-0 rounded-lg border border-territory-border bg-territory-surface px-3 text-sm text-territory-ink outline-none focus-visible:ring-2 focus-visible:ring-territory-brand sm:w-auto";

export function GastronomyDetailMenuSection({
  view,
  onSelectItem,
  hasMenu,
}: {
  view: GastronomyDetailMenuView;
  onSelectItem: (item: MenuItemWithRelations) => void;
  hasMenu: boolean;
}) {
  const onActiveSectionRef = useRef(view.setActiveCategory);
  onActiveSectionRef.current = view.setActiveCategory;
  const activeCategoryRef = useRef(view.activeCategory);
  activeCategoryRef.current = view.activeCategory;

  // Scrollspy: ao rolar a página, a categoria ativa acompanha a seção que
  // está sob as barras fixas. Listener passivo com rAF — sem custo por frame.
  useEffect(() => {
    if (view.menuSections.length <= 1) return;

    let frame = 0;
    const updateActiveFromScroll = () => {
      frame = 0;
      const elements = document.querySelectorAll<HTMLElement>(
        "[data-menu-section]",
      );
      if (elements.length === 0) return;
      const positions = Array.from(elements, (element) => ({
        id: element.dataset.menuSection ?? "",
        top: element.getBoundingClientRect().top,
      })).filter((position) => position.id);
      const nextId = pickScrollspyActiveId(
        positions,
        MENU_SCROLLSPY_ACTIVATION_OFFSET,
      );
      if (nextId && nextId !== activeCategoryRef.current) {
        onActiveSectionRef.current(nextId);
      }
    };
    const scheduleUpdate = () => {
      if (frame === 0) {
        frame = window.requestAnimationFrame(updateActiveFromScroll);
      }
    };

    updateActiveFromScroll();
    window.addEventListener("scroll", scheduleUpdate, { passive: true });
    window.addEventListener("resize", scheduleUpdate);
    return () => {
      if (frame !== 0) window.cancelAnimationFrame(frame);
      window.removeEventListener("scroll", scheduleUpdate);
      window.removeEventListener("resize", scheduleUpdate);
    };
  }, [view.menuSections]);

  const visibleSections = view.menuSections.filter(
    (section) => section.items.length > 0,
  );

  return (
    <section
      id="cardapio"
      className={cn("space-y-4 text-territory-ink", MENU_SECTION_SCROLL_MARGIN_CLASS)}
    >
      <div className="flex items-end justify-between gap-4">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.16em] text-territory-brand">
            Cardápio
          </p>
          <h2 className="mt-1 font-heading text-xl font-bold sm:text-2xl">
            Cardápio
          </h2>
        </div>
        <span className="shrink-0 text-sm text-territory-muted">
          {view.totalFilteredCount}{" "}
          {view.totalFilteredCount === 1 ? "item" : "itens"}
        </span>
      </div>

      <div className="rounded-2xl border border-territory-border bg-territory-surface p-3 shadow-sm sm:p-4">
        <div className="relative">
          <Search
            className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-territory-muted"
            aria-hidden="true"
          />
          <Input
            value={view.query}
            onChange={(event) => view.setQuery(event.target.value)}
            placeholder="Buscar no cardápio"
            aria-label="Buscar no cardápio"
            className="h-11 border-territory-border bg-territory-surface pl-10 text-territory-ink placeholder:text-territory-muted focus-visible:ring-territory-brand"
          />
        </div>

        <div className="mt-3 grid grid-cols-2 gap-2 sm:flex sm:flex-wrap sm:items-center">
          <label className="sr-only" htmlFor="public-menu-price-filter">
            Filtrar por preço
          </label>
          <select
            id="public-menu-price-filter"
            value={view.priceFilter}
            onChange={(event) =>
              view.setPriceFilter(
                event.target.value as GastronomyDetailMenuView["priceFilter"],
              )
            }
            className={selectClass}
            aria-label="Filtrar por preço"
          >
            <option value="all">Preço</option>
            <option value="under-20">Até R$ 20</option>
            <option value="20-to-35">R$ 20 a R$ 35</option>
            <option value="over-35">Acima de R$ 35</option>
          </select>

          <label className="sr-only" htmlFor="public-menu-sort">
            Ordenar cardápio
          </label>
          <select
            id="public-menu-sort"
            value={view.sortMode}
            onChange={(event) =>
              view.setSortMode(
                event.target.value as GastronomyDetailMenuView["sortMode"],
              )
            }
            className={selectClass}
            aria-label="Ordenar cardápio"
          >
            <option value="relevance">Relevância</option>
            <option value="popular">Mais vendidos</option>
            <option value="price-asc">Menor preço</option>
            <option value="price-desc">Maior preço</option>
          </select>

          <div className="col-span-2 flex items-center justify-between gap-3 sm:col-span-1 sm:ml-auto">
            <span className="text-xs font-medium text-territory-muted">
              Visualização
            </span>
            <div
              className="inline-flex rounded-lg border border-territory-border bg-territory-surface p-1"
              aria-label="Visualização dos itens"
            >
              <button
                type="button"
                aria-label="Visualizar em lista"
                aria-pressed={view.viewMode === "list"}
                onClick={() => view.setViewMode("list")}
                className={cn(
                  "inline-flex h-11 w-11 items-center justify-center rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-territory-brand",
                  view.viewMode === "list"
                    ? "bg-territory-brand text-territory-on-image"
                    : "text-territory-muted hover:bg-territory-raised hover:text-territory-ink",
                )}
              >
                <ListIcon className="h-4 w-4" aria-hidden="true" />
              </button>
              <button
                type="button"
                aria-label="Visualizar em grade"
                aria-pressed={view.viewMode === "grid"}
                onClick={() => view.setViewMode("grid")}
                className={cn(
                  "inline-flex h-11 w-11 items-center justify-center rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-territory-brand",
                  view.viewMode === "grid"
                    ? "bg-territory-brand text-territory-on-image"
                    : "text-territory-muted hover:bg-territory-raised hover:text-territory-ink",
                )}
              >
                <Grid2X2 className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>
          </div>
        </div>

        {view.query ||
        view.priceFilter !== "all" ||
        view.sortMode !== "relevance" ? (
          <button
            type="button"
            onClick={view.clearFilters}
            className="mt-3 inline-flex min-h-[44px] items-center text-sm font-semibold text-territory-brand underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-territory-brand"
          >
            Limpar filtros
          </button>
        ) : null}
      </div>

      {visibleSections.length > 0 ? (
        <div className="space-y-8">
          {visibleSections.map((section) => (
            <section
              key={section.category.id}
              id={menuCategorySectionId(section.category.id)}
              data-menu-section={section.category.id}
              aria-label={section.category.name}
              className={cn("space-y-3", MENU_SECTION_SCROLL_MARGIN_CLASS)}
            >
              <div className="flex items-end justify-between gap-4">
                <h3 className="font-heading text-lg font-bold">
                  {section.category.name}
                </h3>
                <span className="shrink-0 text-sm text-territory-muted">
                  {section.items.length}{" "}
                  {section.items.length === 1 ? "item" : "itens"}
                </span>
              </div>
              <div
                className={
                  view.viewMode === "grid"
                    ? "grid grid-cols-2 gap-3 lg:grid-cols-3 xl:grid-cols-4 2xl:grid-cols-5"
                    : "space-y-4"
                }
              >
                {section.items.map((item) => (
                  <MenuItemCard
                    key={item.id}
                    item={item}
                    onSelect={onSelectItem}
                    layout={view.viewMode}
                  />
                ))}
              </div>
            </section>
          ))}
        </div>
      ) : (
        <div className="rounded-2xl border border-dashed border-territory-border bg-territory-raised/55 p-12 text-center">
          <UtensilsCrossed className="mx-auto h-12 w-12 text-territory-muted/45" aria-hidden="true" />
          <p className="mt-4 text-territory-muted">
            {view.query || view.priceFilter !== "all"
              ? "Nenhum item corresponde aos filtros selecionados."
              : hasMenu
                ? "Nenhum item disponível neste cardápio."
                : "Este estabelecimento ainda não publicou um cardápio operacional."}
          </p>
        </div>
      )}
    </section>
  );
}
