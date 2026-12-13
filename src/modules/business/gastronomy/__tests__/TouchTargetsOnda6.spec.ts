import { readFileSync } from "node:fs";
import { resolve } from "node:path";

import { describe, expect, it } from "vitest";

const read = (path: string) => readFileSync(resolve(process.cwd(), path), "utf8");

const DESTINATION_PANEL =
  "src/modules/business/gastronomy/components/GastronomyDeliveryDestinationPanel.tsx";
const FOOD_CAROUSEL = "src/modules/business/gastronomy/components/FoodSectionCarousel.tsx";
const GASTRONOMY_CARD = "src/modules/business/gastronomy/components/GastronomyCard.tsx";
const REVIEW_CARD = "src/modules/business/gastronomy/components/ReviewCard.tsx";
const REVIEW_FORM = "src/modules/business/gastronomy/components/ReviewForm.tsx";
const PIZZA_BUILDER =
  "src/modules/business/gastronomy/niches/pizzaria/components/PizzaPredefinedBuilder.tsx";
const FAVORITES_PAGE = "src/modules/business/gastronomy/pages/MyFavoritesPage.tsx";

describe("travas de fonte — chips do painel de destino de entrega (onda 6)", () => {
  const source = read(DESTINATION_PANEL);

  it("os 5 chips de ação têm 44px, sem h-8", () => {
    expect(source).not.toContain("h-8");
    expect(source.match(/h-11 min-h-\[44px\] rounded-full px-4 text-xs/g)).toHaveLength(5);
  });

  it("os chips perderam o size sm (o link de login, h-auto, é o único restante)", () => {
    expect(source.match(/size="sm"/g)).toHaveLength(1);
    expect(source).toContain("Entrar ou cadastrar");
  });

  it("os rótulos dos chips seguem presentes", () => {
    expect(source).toContain("Atualizar");
    expect(source).toContain("Alterar");
    expect(source).toContain("Usar localização atual");
    expect(source).toContain("Fechar");
  });
});

describe("travas de fonte — setas do carrossel de comidas (onda 6)", () => {
  it("Anterior/Próximo têm 44px, sem h-8 w-8", () => {
    const source = read(FOOD_CAROUSEL);
    expect(source).not.toContain("h-8 w-8");
    expect(source.match(/flex h-11 w-11 items-center justify-center rounded-full border/g)).toHaveLength(2);
    expect(source).toContain('aria-label="Anterior"');
    expect(source).toContain('aria-label="Próximo"');
  });
});

describe("travas de fonte — favorito e ações de avaliação (onda 6)", () => {
  it("GastronomyCard: coração de favorito tem 44px", () => {
    const source = read(GASTRONOMY_CARD);
    expect(source).toContain(
      "absolute right-2 top-2 flex h-11 w-11 items-center justify-center rounded-full bg-black/50",
    );
    expect(source).toContain("Adicionar aos favoritos");
  });

  it("ReviewCard: botão do menu de ações tem 44px", () => {
    const source = read(REVIEW_CARD);
    expect(source).not.toContain('className="h-8 w-8"');
    // Onda 14: o botão ganhou aria-label — a trava segue exigindo os 44px.
    expect(source).toContain(
      '<Button variant="ghost" size="icon" className="h-11 w-11" aria-label="Ações da avaliação">',
    );
  });

  it("ReviewForm: botões de estrela têm área de toque de 44px (ícone segue h-8 w-8)", () => {
    const source = read(REVIEW_FORM);
    expect(source).toContain(
      "flex h-11 w-11 items-center justify-center rounded-full transition-transform hover:scale-110",
    );
    expect(source).toContain("h-8 w-8 ${");
    expect(source).toContain("estrelas`");
  });

  it("MyFavoritesPage: botão de limpar busca tem 44px e o campo reserva o espaço", () => {
    const source = read(FAVORITES_PAGE);
    expect(source).toContain("flex h-11 w-11 -translate-y-1/2 items-center justify-center rounded-full");
    expect(source).not.toContain("flex h-8 w-8 -translate-y-1/2");
    expect(source).toContain("pl-9 pr-12");
    expect(source).toContain('aria-label="Limpar busca"');
  });
});

describe("travas de fonte — steppers da pizzaria (onda 6)", () => {
  it("PizzaPredefinedBuilder: steppers de extras têm 44px, sem h-8 w-8", () => {
    const source = read(PIZZA_BUILDER);
    expect(source).not.toContain('className="h-8 w-8"');
    // onda 8: steppers de quantidade do builder ganharam o mesmo 44px (2 extras + 2 quantidade)
    expect(source.match(/className="h-11 w-11"/g)).toHaveLength(4);
    expect(source).toContain("updateExtraQuantity(extra, -1)");
    expect(source).toContain("updateExtraQuantity(extra, 1)");
  });
});
