import { readFileSync, readdirSync } from "node:fs";
import { join, resolve } from "node:path";

import { render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { CategoryNav } from "../pages/GastronomyDetailNavigation";
import type { MenuCategory } from "../types";

const read = (path: string) => readFileSync(resolve(process.cwd(), path), "utf8");

const BASE = "src/modules/business/gastronomy";
const DETAIL_NAV = `${BASE}/pages/GastronomyDetailNavigation.tsx`;
const PREMIUM_PAGE = `${BASE}/pages/GastronomyPremiumDetailPage.tsx`;
const CHECKOUT = `${BASE}/pages/GastronomyCheckoutSurface.tsx`;

const walkTsx = (dir: string): string[] =>
  readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) return walkTsx(full);
    return entry.name.endsWith(".tsx") && !full.includes("__tests__") ? [full] : [];
  });

const countOccurrences = (source: string, token: string) =>
  source.split(token).length - 1;

/**
 * Onda 19 — "onde você está" não anunciado / anunciado com a semântica errada.
 *
 * As ondas 5–18 fecharam tamanho (44px), nome acessível, `alt`, teclado,
 * campos sem nome e estado de EXPANSÃO (`aria-expanded`, onda 18). Faltava
 * o estado de LOCALIZAÇÃO ATUAL: onde a pessoa está dentro de um conjunto
 * ordenado (trilho de categorias por scrollspy, etapas do checkout).
 *
 * A regra da classe: `aria-pressed` anuncia um botão de ALTERNÂNCIA — um
 * estado que o próprio botão liga/desliga ao ser pressionado. O estado
 * ativo do scrollspy muda SEM a pessoa pressionar nada (ela rola a página)
 * e clicar no chip ativo não desliga coisa alguma: o chip NAVEGA até a
 * seção. Isso é localização atual, e o anúncio é `aria-current`. No
 * stepper do checkout o estado nem existia fora do visual (cor/negrito):
 * o anúncio é `aria-current="step"` + o estado em texto (`sr-only`).
 *
 * Auditoria do módulo inteiro (medida antes de mexer): 25 `aria-pressed`
 * em 9 arquivos de produção. 23 são alternâncias de verdade (a pessoa
 * pressiona e o estado do próprio botão muda) — sem toque, travados na
 * varredura desta spec:
 * - `CheckoutSections` (2): modo de pagamento/entrega do checkout;
 * - `ReviewCard` (2): votos útil/não útil da avaliação;
 * - `GastronomyCheckoutSurface` (4): endereço salvo/outro (2 layouts);
 * - `MenuManagementPage` (2) e `GastronomyDetailMenuSection` (2):
 *   exibição lista/grade;
 * - `FilterControls` da landing (5): ordenação, "aberto agora" (×2) e
 *   layout grade/lista;
 * - `GastronomyLandingPage` (1): chip de cozinha — clicar no ativo LIMPA
 *   o filtro (alternância real);
 * - `GastronomyPremiumDetailPage` (5 dos 6): favorito + 4 filtros de
 *   dieta.
 *
 * Defeitos (3 pontos, todos de localização atual):
 * 1. `CategoryNav` (detalhe): chip de categoria com `aria-pressed` — o
 *    clique rola até a seção e o scrollspy mantém a ativa sincronizada
 *    na rolagem manual. CORRIGIDO: `aria-current`.
 * 2. Trilho de categorias da página premium: mesmo desenho (clique rola
 *    até a seção; scrollspy dirige a ativa) com `aria-pressed` E
 *    `aria-label="Filtrar por X"` — o chip não filtra nada (as seções
 *    seguem todas no DOM; quem filtra é busca/dieta). CORRIGIDO:
 *    `aria-current` e o nome acessível volta a ser o texto visível
 *    ("Nome (N)"), que é o que a pessoa vê.
 * 3. `Stepper` do checkout (Endereço → Pagamento → Revisão): etapa atual
 *    só em cor/negrito e concluída só no ícone de check decorativo.
 *    CORRIGIDO: `aria-current="step"` na etapa atual, círculo decorativo
 *    fora da leitura e estado em texto `sr-only` ("etapa atual" /
 *    "etapa concluída").
 *
 * Auditado e sem toque, com motivo:
 * - Estrelas do `ReviewForm`: a nota escolhida aparece em texto ao lado
 *   das estrelas na ordem de leitura ("Bom", "Ótimo"…), mas o botão da
 *   estrela não anuncia a seleção — converter pra radiogroup é refator
 *   de widget, candidato registrado pra próxima onda desta lane.
 * - `OrderTrackingSurface` tem o próprio indicador de progresso do
 *   pedido — superfície da lane de clientes, fora desta onda.
 */

function category(id: string, name: string): MenuCategory {
  return {
    id,
    menu_id: "menu-1",
    name,
    description: null,
    display_order: 0,
    is_active: true,
    created_at: "2026-01-01T00:00:00Z",
    updated_at: "2026-01-01T00:00:00Z",
    items: [],
  } as MenuCategory;
}

const categories = [
  category("all", "Todas"),
  category("pizzas", "Pizzas"),
  category("bebidas", "Bebidas"),
];

describe("Onda 19 — estado atual (aria-current) nos trilhos e no stepper", () => {
  beforeEach(() => {
    HTMLElement.prototype.scrollIntoView = vi.fn();
  });

  it("CategoryNav anuncia a categoria ativa com aria-current, não aria-pressed", () => {
    const source = read(DETAIL_NAV);
    expect(source).toContain('aria-current={isActive ? "true" : undefined}');
    expect(source).not.toContain("aria-pressed");
  });

  it("CategoryNav renderizada: só o chip ativo carrega aria-current", () => {
    render(
      <CategoryNav
        categories={categories}
        activeCategory="pizzas"
        onSelect={() => {}}
        itemCounts={{ all: 6, pizzas: 3, bebidas: 3 }}
      />,
    );

    const active = screen.getByRole("button", { name: /Pizzas/ });
    expect(active.getAttribute("aria-current")).toBe("true");
    expect(active.getAttribute("aria-pressed")).toBeNull();

    const inactive = screen.getByRole("button", { name: /Bebidas/ });
    expect(inactive.getAttribute("aria-current")).toBeNull();
    expect(inactive.getAttribute("aria-pressed")).toBeNull();
  });

  it("trilho premium: aria-current e nome acessível igual ao texto visível", () => {
    const source = read(PREMIUM_PAGE);
    expect(source).toContain(
      'aria-current={activeCategory === category.id ? "true" : undefined}',
    );
    // O chip navega (rola até a seção); não filtra. O aria-label de filtro
    // escondia até a contagem do nome acessível.
    expect(source).not.toContain("aria-label={`Filtrar por ${category.name}`}");
    expect(source).not.toContain("aria-pressed={activeCategory === category.id}");
  });

  it("premium mantém as 5 alternâncias de verdade (favorito + 4 dietas)", () => {
    const source = read(PREMIUM_PAGE);
    expect(source).toContain("aria-pressed={isFavorited}");
    expect(source).toContain("aria-pressed={veganOnly}");
    expect(source).toContain("aria-pressed={vegetarianOnly}");
    expect(source).toContain("aria-pressed={glutenFreeOnly}");
    expect(source).toContain("aria-pressed={lactoseFreeOnly}");
    expect(countOccurrences(source, "aria-pressed")).toBe(5);
  });

  it("stepper do checkout anuncia etapa atual e concluída fora do visual", () => {
    const source = read(CHECKOUT);
    expect(source).toContain(
      'aria-current={index === activeStep ? "step" : undefined}',
    );
    expect(source).toContain('<span className="sr-only"> (etapa atual)</span>');
    expect(source).toContain('<span className="sr-only"> (etapa concluída)</span>');
  });

  it("varredura: aria-pressed restante é só alternância de verdade (inventário exato)", () => {
    const expected: Record<string, number> = {
      "checkout/CheckoutSections.tsx": 2,
      "components/ReviewCard.tsx": 2,
      "pages/GastronomyCheckoutSurface.tsx": 4,
      "pages/GastronomyDetailMenuSection.tsx": 2,
      "pages/GastronomyLandingPage.tsx": 1,
      "pages/GastronomyPremiumDetailPage.tsx": 5,
      "pages/MenuManagementPage.tsx": 2,
      "pages/landing/components/FilterControls.tsx": 5,
    };

    const found: Record<string, number> = {};
    for (const file of walkTsx(resolve(process.cwd(), BASE))) {
      const count = countOccurrences(readFileSync(file, "utf8"), "aria-pressed");
      if (count > 0) {
        found[file.slice(resolve(process.cwd(), BASE).length + 1)] = count;
      }
    }
    expect(found).toEqual(expected);
  });

  it("varredura: aria-current só existe nos 3 pontos da classe", () => {
    const withCurrent: string[] = [];
    for (const file of walkTsx(resolve(process.cwd(), BASE))) {
      if (readFileSync(file, "utf8").includes("aria-current")) {
        withCurrent.push(file.slice(resolve(process.cwd(), BASE).length + 1));
      }
    }
    expect(withCurrent.sort()).toEqual([
      "pages/GastronomyCheckoutSurface.tsx",
      "pages/GastronomyDetailNavigation.tsx",
      "pages/GastronomyPremiumDetailPage.tsx",
    ]);
  });
});
