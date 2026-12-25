import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { PizzaCatalog } from "../niches/pizzaria/types";
import { PizzaAdminPanel } from "../niches/pizzaria/components/PizzaAdminPanel";

const TS = "2026-12-18T00:00:00.000Z";

const catalog: PizzaCatalog = {
  config: {
    id: "config-1",
    business_id: "business-1",
    default_price_rule: "highest_price",
    allow_half_half: true,
    allow_three_flavors: true,
    allow_four_flavors: true,
    is_active: true,
    created_at: TS,
    updated_at: TS,
  },
  sizes: [],
  flavors: [
    {
      id: "flavor-1",
      business_id: "business-1",
      name: "Vegetariana Picante",
      description: null,
      base_price: 45,
      is_available: true,
      is_vegetarian: true,
      is_vegan: false,
      is_spicy: true,
      allergens: [],
      ingredients: ["tomate"],
      display_order: 0,
      created_at: TS,
      updated_at: TS,
    },
  ],
  edges: [],
  doughs: [],
};

const getCatalog = vi.fn(async () => catalog);
const upsertFlavor = vi.fn(async () => catalog.flavors[0]);

vi.mock("@/core/business/niches/pizzaria/PizzaAdminService", () => ({
  PizzaAdminService: {
    getCatalog: (...args: unknown[]) => getCatalog(...(args as [])),
    upsertFlavor: (...args: unknown[]) => upsertFlavor(...(args as [])),
    upsertSize: vi.fn(),
    upsertEdge: vi.fn(),
    upsertDough: vi.fn(),
    upsertConfig: vi.fn(),
    setAvailability: vi.fn(),
  },
}));

vi.mock("sonner", () => ({
  toast: { success: vi.fn(), error: vi.fn() },
}));

describe("PizzaAdminPanel — flags do sabor (onda 300A)", () => {
  beforeEach(() => {
    getCatalog.mockClear();
    upsertFlavor.mockClear();
  });

  it("editar sabor preserva vegetariano/picante em vez de apagar com false fixo", async () => {
    render(<PizzaAdminPanel businessId="business-1" userId="user-1" />);

    await screen.findByText("Vegetariana Picante");
    // Botões "Editar": config do nicho + sabor.
    fireEvent.click(screen.getAllByRole("button", { name: "Editar" })[1]);

    expect(await screen.findByRole("switch", { name: /vegetariano/i })).toHaveAttribute(
      "aria-checked",
      "true",
    );
    expect(screen.getByRole("switch", { name: /vegano/i })).toHaveAttribute(
      "aria-checked",
      "false",
    );
    expect(screen.getByRole("switch", { name: /picante/i })).toHaveAttribute(
      "aria-checked",
      "true",
    );

    fireEvent.click(screen.getByRole("button", { name: "Atualizar" }));

    await waitFor(() => expect(upsertFlavor).toHaveBeenCalledTimes(1));
    expect(upsertFlavor.mock.calls[0][1]).toMatchObject({
      id: "flavor-1",
      is_vegetarian: true,
      is_vegan: false,
      is_spicy: true,
    });
  });

  it("gestor consegue desmarcar picante ao editar (flag é do formulário, não do snapshot)", async () => {
    render(<PizzaAdminPanel businessId="business-1" userId="user-1" />);

    await screen.findByText("Vegetariana Picante");
    fireEvent.click(screen.getAllByRole("button", { name: "Editar" })[1]);

    fireEvent.click(await screen.findByRole("switch", { name: /picante/i }));
    fireEvent.click(screen.getByRole("button", { name: "Atualizar" }));

    await waitFor(() => expect(upsertFlavor).toHaveBeenCalledTimes(1));
    expect(upsertFlavor.mock.calls[0][1]).toMatchObject({
      is_vegetarian: true,
      is_spicy: false,
    });
  });

  it("criar sabor permite marcar vegano (antes nascia sempre false, sem UI)", async () => {
    render(<PizzaAdminPanel businessId="business-1" userId="user-1" />);

    await screen.findByText("Vegetariana Picante");
    // Botões "Adicionar": tamanhos, sabores, bordas, massas.
    fireEvent.click(screen.getAllByRole("button", { name: "Adicionar" })[1]);

    fireEvent.change(await screen.findByLabelText("Nome"), {
      target: { value: "Vegana da Casa" },
    });
    fireEvent.change(screen.getByLabelText("Preço base (R$)"), {
      target: { value: "50" },
    });
    fireEvent.click(screen.getByRole("switch", { name: /vegano/i }));
    fireEvent.click(screen.getByRole("button", { name: "Criar" }));

    await waitFor(() => expect(upsertFlavor).toHaveBeenCalledTimes(1));
    expect(upsertFlavor.mock.calls[0][1]).toMatchObject({
      name: "Vegana da Casa",
      is_vegetarian: false,
      is_vegan: true,
      is_spicy: false,
    });
  });
});
