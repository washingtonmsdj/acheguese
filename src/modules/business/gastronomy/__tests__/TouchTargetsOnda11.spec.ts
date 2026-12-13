import { readFileSync } from "node:fs";
import { resolve } from "node:path";

import { describe, expect, it } from "vitest";

const read = (path: string) => readFileSync(resolve(process.cwd(), path), "utf8");

const BASE = "src/modules/business/gastronomy";
const CHECKOUT_SECTIONS = `${BASE}/checkout/CheckoutSections.tsx`;
const SEARCH_BAR = `${BASE}/pages/landing/components/SearchBar.tsx`;
const FILTER_CONTROLS = `${BASE}/pages/landing/components/FilterControls.tsx`;
const ADVANCED_FILTERS = `${BASE}/pages/landing/components/AdvancedFiltersPanel.tsx`;
const FAVORITES_PAGE = `${BASE}/pages/MyFavoritesPage.tsx`;
const PIZZA_BUILDER = `${BASE}/niches/pizzaria/components/PizzaBuilder.tsx`;
const SHARE_DIALOG = `${BASE}/components/GastronomyShareDialog.tsx`;
const DETAIL_MENU = `${BASE}/pages/GastronomyDetailMenuSection.tsx`;
const PREMIUM_DETAIL = `${BASE}/pages/GastronomyPremiumDetailPage.tsx`;
const DESTINATION_PANEL = `${BASE}/components/GastronomyDeliveryDestinationPanel.tsx`;

/**
 * Onda 11 — busca/filtros da landing e campos do cliente a 44px.
 *
 * As ondas 5–10 fecharam botões, clicáveis e os campos de GESTÃO. A mesma
 * causa raiz (regra global de 44px não cobre campos de texto; Input do
 * design system nasce `h-10`) seguia aberta no lado do cliente:
 * os 11 campos do checkout, a busca de favoritos, a busca de sabores da
 * pizzaria e o campo do diálogo de compartilhar nasciam com 40px, e o
 * botão "Limpar busca" da SearchBar da landing tinha ~28px (p-1.5 + ícone).
 * Correção: override `h-11` por ponto de uso, como nas ondas anteriores.
 */
const inputTags = (source: string) =>
  [...source.matchAll(/<Input\b[\s\S]*?\/>/g)].map((m) => m[0]);

describe("travas de fonte — busca/filtros da landing e campos do cliente a 44px (onda 11)", () => {
  it("CheckoutSections: os 11 campos do cliente (endereço, recebedor, troco) têm h-11", () => {
    const tags = inputTags(read(CHECKOUT_SECTIONS));
    expect(tags).toHaveLength(11);
    for (const tag of tags) {
      expect(tag).toContain("h-11");
    }
  });

  it("SearchBar: campo de busca da landing segue ≥44px (h-12/h-14)", () => {
    const tags = inputTags(read(SEARCH_BAR));
    expect(tags).toHaveLength(1);
    expect(tags[0]).toContain("h-12");
    expect(tags[0]).toContain("sm:h-14");
  });

  it("SearchBar: botão Limpar busca tem alvo de 44px (h-11 w-11), sem padding pequeno", () => {
    const source = read(SEARCH_BAR);
    expect(source).toContain('aria-label="Limpar busca"');
    expect(source).toContain("inline-flex h-11 w-11 items-center justify-center");
    expect(source).not.toContain("p-1.5 sm:p-2");
  });

  it("SearchBar: chips de buscas em alta seguem clicáveis por teclado com 44px (onda 9)", () => {
    const source = read(SEARCH_BAR);
    expect(source).toContain('role="button"');
    expect(source).toContain("min-h-[44px]");
  });

  it("FilterControls: select de ordenação e botões seguem a 44px", () => {
    const source = read(FILTER_CONTROLS);
    expect(source).toContain('className="h-11 w-full rounded-lg text-[11px]"');
    expect(source).toContain("min-h-[44px]");
    expect(source).toContain('className="h-11 rounded-lg px-2 sm:gap-1.5 sm:px-3"');
  });

  it("AdvancedFiltersPanel: SelectTrigger e itens seguem a 44px", () => {
    const source = read(ADVANCED_FILTERS);
    expect(source).toContain('className="h-11 min-h-[44px] bg-secondary/50"');
    expect(source).toContain('className="min-h-[44px]"');
  });

  it("MyFavoritesPage: busca de favoritos tem h-11 (classes de território preservadas)", () => {
    const tags = inputTags(read(FAVORITES_PAGE));
    const search = tags.filter((t) => t.includes("Buscar nos favoritos"));
    expect(search).toHaveLength(1);
    expect(search[0]).toContain("h-11");
    expect(search[0]).toContain("pl-9 pr-12");
  });

  it("PizzaBuilder: busca de sabores tem h-11", () => {
    const tags = inputTags(read(PIZZA_BUILDER));
    expect(tags).toHaveLength(1);
    expect(tags[0]).toContain('className="h-11"');
    expect(tags[0]).toContain("flavorSearch");
  });

  it("GastronomyShareDialog: campo do link tem h-11 e o botão copiar segue h-11 w-11", () => {
    const source = read(SHARE_DIALOG);
    // Onda 17: o campo ganhou aria-label — segue readOnly h-11.
    expect(source).toContain('readOnly aria-label="Link para compartilhar" className="h-11 text-xs"');
    expect(source).toContain('size="icon" className="h-11 w-11"');
  });

  it("Detalhe do cardápio: busca e selects seguem a 44px (regressão)", () => {
    const source = read(DETAIL_MENU);
    const tags = inputTags(source);
    expect(tags).toHaveLength(1);
    expect(tags[0]).toContain("h-11");
    expect(source).toContain('"h-11 w-full min-w-0 rounded-lg border');
  });

  it("Detalhe premium: busca de pratos segue h-11 (regressão onda 4)", () => {
    const tags = inputTags(read(PREMIUM_DETAIL));
    const search = tags.filter((t) => t.includes("Buscar pratos"));
    expect(search).toHaveLength(1);
    expect(search[0]).toContain("h-11");
  });

  it("Painel de destino: campo de endereço e botão Buscar seguem h-11 (regressão onda 8)", () => {
    const source = read(DESTINATION_PANEL);
    expect(source).toContain('className="h-11 text-sm"');
    expect(source).toContain('className="h-11 rounded-xl px-4 text-sm"');
  });
});
