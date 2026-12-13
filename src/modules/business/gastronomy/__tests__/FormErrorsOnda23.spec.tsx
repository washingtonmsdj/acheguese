import { readFileSync } from "node:fs";
import { resolve } from "node:path";

import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { PizzaBuilder } from "../niches/pizzaria/components/PizzaBuilder";
import { PizzaPredefinedBuilder } from "../niches/pizzaria/components/PizzaPredefinedBuilder";
import type { PizzaCatalog } from "../niches/pizzaria/types";
import type { MenuItemWithRelations } from "../types/menu";

const read = (path: string) => readFileSync(resolve(process.cwd(), path), "utf8");

const BASE = "src/modules/business/gastronomy/niches/pizzaria/components";
const BUILDER = `${BASE}/PizzaBuilder.tsx`;
const PREDEFINED_BUILDER = `${BASE}/PizzaPredefinedBuilder.tsx`;

const BUILDER_ERROR_ID = "pizza-builder-errors";
const PREDEFINED_ERROR_ID = "pizza-predefined-builder-errors";
const PREDEFINED_UNCONFIGURED_ID = "pizza-predefined-builder-unconfigured";

const TS = "2026-04-25T00:00:00.000Z";

function makeItem(name: string): MenuItemWithRelations {
  return {
    id: "pizza-item",
    category_id: "cat-pizza",
    name,
    base_price: 40,
    is_vegetarian: false,
    is_vegan: false,
    is_gluten_free: false,
    is_lactose_free: false,
    is_spicy: false,
    is_available: true,
    is_featured: false,
    display_order: 1,
    metadata: {},
    created_at: TS,
    updated_at: TS,
    addons: [],
  };
}

function makeCatalog(overrides: Partial<PizzaCatalog> = {}): PizzaCatalog {
  return {
    config: {
      id: "config",
      business_id: "business-1",
      default_price_rule: "highest_price",
      allow_half_half: true,
      allow_three_flavors: true,
      allow_four_flavors: true,
      is_active: true,
      created_at: TS,
      updated_at: TS,
    },
    sizes: [
      {
        id: "broto",
        business_id: "business-1",
        name: "Broto",
        slug: "broto",
        slices: 4,
        diameter_cm: 20,
        base_price: 10,
        max_flavors: 1,
        display_order: 1,
        is_available: true,
        created_at: TS,
        updated_at: TS,
      },
      {
        id: "media",
        business_id: "business-1",
        name: "Media",
        slug: "media",
        slices: 6,
        diameter_cm: 30,
        base_price: 15,
        max_flavors: 2,
        display_order: 2,
        is_available: true,
        created_at: TS,
        updated_at: TS,
      },
    ],
    flavors: [
      {
        id: "calabresa",
        business_id: "business-1",
        name: "Calabresa",
        base_price: 40,
        is_available: true,
        is_vegetarian: false,
        is_vegan: false,
        is_spicy: false,
        allergens: [],
        ingredients: [],
        display_order: 1,
        created_at: TS,
        updated_at: TS,
      },
      {
        id: "portuguesa",
        business_id: "business-1",
        name: "Portuguesa",
        base_price: 50,
        is_available: true,
        is_vegetarian: false,
        is_vegan: false,
        is_spicy: false,
        allergens: [],
        ingredients: [],
        display_order: 2,
        created_at: TS,
        updated_at: TS,
      },
    ],
    edges: [
      {
        id: "catupiry",
        business_id: "business-1",
        name: "Catupiry",
        price: 8,
        is_available: true,
        display_order: 1,
        created_at: TS,
        updated_at: TS,
      },
    ],
    doughs: [
      {
        id: "tradicional",
        business_id: "business-1",
        name: "Tradicional",
        price_adjustment: 0,
        is_available: true,
        display_order: 1,
        created_at: TS,
        updated_at: TS,
      },
      {
        id: "pan",
        business_id: "business-1",
        name: "Pan",
        price_adjustment: 5,
        is_available: true,
        display_order: 2,
        created_at: TS,
        updated_at: TS,
      },
    ],
    ...overrides,
  };
}

/**
 * Onda 23 — erros de validação dos builders de pizzaria anunciados e associados.
 *
 * A onda 22 fechou a classe dos erros de formulário na gestão (página de
 * configuração): erro solto, sem `role="alert"` e sem vínculo com o controle
 * julgado. A mesma classe vivia na superfície do cliente do nicho de
 * pizzaria, nos dois builders:
 * - `PizzaBuilder` (linha ~279): a lista de erros da validação da montagem
 *   saía num `<div>` sem `id`, sem `role="alert"` e sem associação com
 *   nenhum dos controles que os erros julgam (tamanho, sabores, borda e
 *   massa são botões de seleção).
 * - `PizzaPredefinedBuilder` (linha ~592): o mesmo bloco solto; e o aviso
 *   de "item não configurado como sabor" (linha ~261), que substitui o
 *   builder inteiro, também nascia sem `role="alert"`.
 *
 * Correção no mesmo contrato da onda 22: bloco de erro com `id` +
 * `role="alert"`; cada controle julgado com `aria-invalid` +
 * `aria-describedby` apontando pro bloco enquanto há erro (omitido sem
 * erro). Nenhum pixel muda.
 */
describe("onda 23 — erros dos builders de pizzaria são anunciados e associados", () => {
  it("fonte: o bloco de erros do PizzaBuilder tem id e role=alert", () => {
    const source = read(BUILDER);
    expect(source).toContain(`"${BUILDER_ERROR_ID}"`);
    const block = source.match(/<div\b[^>]*id=\{BUILDER_ERROR_ID\}[^>]*>/)?.[0];
    expect(block).toBeTruthy();
    expect(block).toContain('role="alert"');
  });

  it("fonte: os controles julgados do PizzaBuilder apontam pro bloco de erros", () => {
    const source = read(BUILDER);
    // tamanho, sabores, borda, massa e o botão de adicionar
    const describedby = source.match(
      /aria-describedby=\{hasErrors \? BUILDER_ERROR_ID : undefined\}/g,
    );
    expect(describedby?.length).toBeGreaterThanOrEqual(5);
    const invalid = source.match(/aria-invalid=\{hasErrors\}/g);
    expect(invalid?.length).toBeGreaterThanOrEqual(5);
  });

  it("fonte: os dois blocos destrutivos do PizzaPredefinedBuilder têm id e role=alert", () => {
    const source = read(PREDEFINED_BUILDER);
    const unconfigured = source.match(
      /<div\b[^>]*id=\{PREDEFINED_UNCONFIGURED_ID\}[^>]*>/,
    )?.[0];
    expect(unconfigured).toBeTruthy();
    expect(unconfigured).toContain('role="alert"');
    const block = source.match(/<div\b[^>]*id=\{PREDEFINED_ERROR_ID\}[^>]*>/)?.[0];
    expect(block).toBeTruthy();
    expect(block).toContain('role="alert"');
    const describedby = source.match(
      /aria-describedby=\{hasErrors \? PREDEFINED_ERROR_ID : undefined\}/g,
    );
    expect(describedby?.length).toBeGreaterThanOrEqual(5);
  });

  it("fonte: nenhum bloco destrutivo dos builders é um bloco solto (varredura)", () => {
    for (const path of [BUILDER, PREDEFINED_BUILDER]) {
      const source = read(path);
      const destructiveBlocks = [
        ...source.matchAll(/<div\b[^>]*border-destructive[^>]*>/g),
      ].map((m) => m[0]);
      expect(destructiveBlocks.length).toBeGreaterThanOrEqual(1);
      for (const block of destructiveBlocks) {
        expect(block).toContain('role="alert"');
        expect(block).toContain("id={");
      }
    }
  });

  it("renderizado: PizzaBuilder válido não anuncia erro nem marca controles", () => {
    render(
      <PizzaBuilder
        businessId="business-1"
        item={makeItem("Pizza Montavel")}
        catalog={makeCatalog()}
        onAddToCart={vi.fn()}
      />,
    );
    expect(screen.queryByRole("alert")).toBeNull();
    const sizeButton = screen.getByRole("button", { name: /Media/ });
    expect(sizeButton.getAttribute("aria-invalid")).toBe("false");
    expect(sizeButton.hasAttribute("aria-describedby")).toBe(false);
    const flavorCard = screen.getByRole("button", { name: /Calabresa/ });
    expect(flavorCard.getAttribute("aria-invalid")).toBe("false");
    expect(flavorCard.hasAttribute("aria-describedby")).toBe(false);
  });

  it("renderizado: tamanho indisponível anuncia o erro e o associa aos controles julgados", () => {
    const catalog = makeCatalog({
      sizes: [
        {
          id: "broto",
          business_id: "business-1",
          name: "Broto",
          slug: "broto",
          slices: 4,
          diameter_cm: 20,
          base_price: 10,
          max_flavors: 1,
          display_order: 1,
          is_available: false,
          created_at: TS,
          updated_at: TS,
        },
        ...makeCatalog().sizes.slice(1),
      ],
    });
    render(
      <PizzaBuilder
        businessId="business-1"
        item={makeItem("Pizza Montavel")}
        catalog={catalog}
        onAddToCart={vi.fn()}
      />,
    );
    const alert = document.getElementById(BUILDER_ERROR_ID);
    expect(alert).toBeTruthy();
    expect(alert?.getAttribute("role")).toBe("alert");
    expect(alert?.textContent).toContain("Tamanho indisponível: Broto.");
    for (const control of [
      screen.getByRole("button", { name: /Media/ }),
      screen.getByRole("button", { name: /Calabresa/ }),
      screen.getByRole("button", { name: "Sem borda" }),
      screen.getByRole("button", { name: /Catupiry/ }),
      screen.getByRole("button", { name: /Tradicional/ }),
    ]) {
      expect(control.getAttribute("aria-invalid")).toBe("true");
      expect(control.getAttribute("aria-describedby")).toBe(BUILDER_ERROR_ID);
    }
    const addButton = screen.getByRole("button", { name: /Adicionar/ });
    expect(addButton.getAttribute("aria-describedby")).toBe(BUILDER_ERROR_ID);
  });

  it("renderizado: item não configurado como sabor é anunciado no PizzaPredefinedBuilder", () => {
    render(
      <PizzaPredefinedBuilder
        businessId="business-1"
        item={makeItem("Pizza Montavel")}
        catalog={makeCatalog()}
        onAddToCart={vi.fn()}
      />,
    );
    const alert = document.getElementById(PREDEFINED_UNCONFIGURED_ID);
    expect(alert).toBeTruthy();
    expect(alert?.getAttribute("role")).toBe("alert");
    expect(alert?.textContent).toContain("não está configurado como sabor de pizza");
  });

  it("renderizado: sem tamanho disponível, o erro do PizzaPredefinedBuilder é associado a borda e massa", () => {
    render(
      <PizzaPredefinedBuilder
        businessId="business-1"
        item={makeItem("Calabresa")}
        catalog={makeCatalog({ sizes: [] })}
        onAddToCart={vi.fn()}
      />,
    );
    const alert = document.getElementById(PREDEFINED_ERROR_ID);
    expect(alert).toBeTruthy();
    expect(alert?.getAttribute("role")).toBe("alert");
    expect(alert?.textContent).toContain("Selecione um tamanho e sabor.");
    for (const control of [
      screen.getByRole("button", { name: "Sem borda" }),
      screen.getByRole("button", { name: /Catupiry/ }),
      screen.getByRole("button", { name: /Tradicional/ }),
    ]) {
      expect(control.getAttribute("aria-invalid")).toBe("true");
      expect(control.getAttribute("aria-describedby")).toBe(PREDEFINED_ERROR_ID);
    }
  });

  it("renderizado: PizzaPredefinedBuilder válido não anuncia erro nem marca controles", () => {
    render(
      <PizzaPredefinedBuilder
        businessId="business-1"
        item={makeItem("Calabresa")}
        catalog={makeCatalog()}
        onAddToCart={vi.fn()}
      />,
    );
    expect(screen.queryByRole("alert")).toBeNull();
    const sizeButton = screen.getByRole("button", { name: /Media/ });
    expect(sizeButton.getAttribute("aria-invalid")).toBe("false");
    expect(sizeButton.hasAttribute("aria-describedby")).toBe(false);
    const doughButton = screen.getByRole("button", { name: /Tradicional/ });
    expect(doughButton.getAttribute("aria-invalid")).toBe("false");
    expect(doughButton.hasAttribute("aria-describedby")).toBe(false);
  });
});
