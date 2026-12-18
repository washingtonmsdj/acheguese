import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { PizzaAdminPanel } from "../components/PizzaAdminPanel";
import type { PizzaCatalog } from "../types";

const getCatalog = vi.fn();
const upsertFlavor = vi.fn();

vi.mock("@/core/business/niches/pizzaria/PizzaAdminService", () => ({
  PizzaAdminService: {
    getCatalog: (...args: unknown[]) => getCatalog(...args),
    upsertFlavor: (...args: unknown[]) => upsertFlavor(...args),
    upsertSize: vi.fn(),
    upsertEdge: vi.fn(),
    upsertDough: vi.fn(),
    upsertConfig: vi.fn(),
    setAvailability: vi.fn(),
  },
}));

const TS = "2026-12-17T00:00:00.000Z";

function makeCatalog(): PizzaCatalog {
  return {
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
        description: "Pimentão e pimenta",
        base_price: 45,
        is_available: true,
        is_vegetarian: true,
        is_vegan: true,
        is_spicy: true,
        allergens: [],
        ingredients: ["pimentão", "pimenta"],
        display_order: 3,
        created_at: TS,
        updated_at: TS,
      },
    ],
    edges: [],
    doughs: [],
  };
}

describe("PizzaAdminPanel — flags dietéticas do sabor (onda 24)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    getCatalog.mockResolvedValue(makeCatalog());
    upsertFlavor.mockResolvedValue({});
  });

  it("editar só o preço preserva is_vegetarian/is_vegan/is_spicy do sabor", async () => {
    render(<PizzaAdminPanel businessId="business-1" userId="user-1" />);

    const editButtons = await screen.findAllByRole("button", { name: "Editar" });
    // Configurações do nicho, depois o único sabor do catálogo.
    fireEvent.click(editButtons[1]);
    const price = await screen.findByLabelText(/Preço base/);
    fireEvent.change(price, { target: { value: "50" } });
    fireEvent.click(screen.getByRole("button", { name: "Atualizar" }));

    await waitFor(() => expect(upsertFlavor).toHaveBeenCalledTimes(1));
    expect(upsertFlavor).toHaveBeenCalledWith(
      "business-1",
      expect.objectContaining({
        id: "flavor-1",
        base_price: 50,
        is_vegetarian: true,
        is_vegan: true,
        is_spicy: true,
      }),
      "user-1",
    );
  });

  it("criar sabor novo nasce com as flags desligadas", async () => {
    render(<PizzaAdminPanel businessId="business-1" userId="user-1" />);

    const addButtons = await screen.findAllByRole("button", { name: "Adicionar" });
    // Tamanhos, Sabores, Bordas, Massas — nesta ordem no painel.
    fireEvent.click(addButtons[1]);
    fireEvent.change(await screen.findByLabelText("Nome"), {
      target: { value: "Calabresa" },
    });
    fireEvent.change(screen.getByLabelText(/Preço base/), {
      target: { value: "40" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Criar" }));

    await waitFor(() => expect(upsertFlavor).toHaveBeenCalledTimes(1));
    expect(upsertFlavor).toHaveBeenCalledWith(
      "business-1",
      expect.objectContaining({
        id: undefined,
        is_vegetarian: false,
        is_vegan: false,
        is_spicy: false,
      }),
      "user-1",
    );
  });
});
