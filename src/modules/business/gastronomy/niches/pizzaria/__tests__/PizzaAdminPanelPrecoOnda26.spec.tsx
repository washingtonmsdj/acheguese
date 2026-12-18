import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { PizzaAdminPanel } from "../components/PizzaAdminPanel";
import type { PizzaCatalog } from "../types";

const getCatalog = vi.fn();
const upsertSize = vi.fn();
const upsertFlavor = vi.fn();
const upsertEdge = vi.fn();
const upsertDough = vi.fn();

vi.mock("@/core/business/niches/pizzaria/PizzaAdminService", () => ({
  PizzaAdminService: {
    getCatalog: (...args: unknown[]) => getCatalog(...args),
    upsertConfig: vi.fn(),
    upsertSize: (...args: unknown[]) => upsertSize(...args),
    upsertFlavor: (...args: unknown[]) => upsertFlavor(...args),
    upsertEdge: (...args: unknown[]) => upsertEdge(...args),
    upsertDough: (...args: unknown[]) => upsertDough(...args),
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
      allow_three_flavors: false,
      allow_four_flavors: false,
      is_active: true,
      created_at: TS,
      updated_at: TS,
    },
    sizes: [],
    flavors: [],
    edges: [],
    doughs: [],
  };
}

// Ordem dos botões "Adicionar": Tamanhos, Sabores, Bordas, Massas.
async function openAddDialog(index: number) {
  const addButtons = await screen.findAllByRole("button", { name: "Adicionar" });
  fireEvent.click(addButtons[index]);
  return screen.findByRole("button", { name: "Criar" });
}

describe("PizzaAdminPanel — preço vazio não vira R$ 0 (onda 26)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    getCatalog.mockResolvedValue(makeCatalog());
    upsertSize.mockResolvedValue({});
    upsertFlavor.mockResolvedValue({});
    upsertEdge.mockResolvedValue({});
    upsertDough.mockResolvedValue({});
  });

  it("sabor sem preço não é gravado como grátis", async () => {
    render(<PizzaAdminPanel businessId="business-1" userId="user-1" />);
    const create = await openAddDialog(1);
    fireEvent.change(screen.getByLabelText("Nome"), { target: { value: "Calabresa" } });
    fireEvent.click(create);

    await waitFor(() => expect(screen.getByLabelText("Nome")).toBeTruthy());
    expect(upsertFlavor).not.toHaveBeenCalled();
  });

  it("borda com preço negativo não é gravada", async () => {
    render(<PizzaAdminPanel businessId="business-1" userId="user-1" />);
    const create = await openAddDialog(2);
    fireEvent.change(screen.getByLabelText("Nome"), { target: { value: "Catupiry" } });
    fireEvent.change(screen.getByLabelText("Preço (R$)"), { target: { value: "-5" } });
    fireEvent.click(create);

    await waitFor(() => expect(screen.getByLabelText("Nome")).toBeTruthy());
    expect(upsertEdge).not.toHaveBeenCalled();
  });

  it("preço zero explícito continua permitido (item incluso/promoção)", async () => {
    render(<PizzaAdminPanel businessId="business-1" userId="user-1" />);
    const create = await openAddDialog(1);
    fireEvent.change(screen.getByLabelText("Nome"), { target: { value: "Mussarela" } });
    fireEvent.change(screen.getByLabelText("Preço base (R$)"), { target: { value: "0" } });
    fireEvent.click(create);

    await waitFor(() => expect(upsertFlavor).toHaveBeenCalledTimes(1));
    expect(upsertFlavor).toHaveBeenCalledWith(
      "business-1",
      expect.objectContaining({ name: "Mussarela", base_price: 0 }),
      "user-1",
    );
  });

  it("tamanho com preço válido grava o valor digitado", async () => {
    render(<PizzaAdminPanel businessId="business-1" userId="user-1" />);
    const create = await openAddDialog(0);
    fireEvent.change(screen.getByLabelText("Nome"), { target: { value: "Grande" } });
    fireEvent.change(screen.getByLabelText("Preço base (R$)"), { target: { value: "49.90" } });
    fireEvent.click(create);

    await waitFor(() => expect(upsertSize).toHaveBeenCalledTimes(1));
    expect(upsertSize).toHaveBeenCalledWith(
      "business-1",
      expect.objectContaining({ name: "Grande", base_price: 49.9 }),
      "user-1",
    );
  });
});
