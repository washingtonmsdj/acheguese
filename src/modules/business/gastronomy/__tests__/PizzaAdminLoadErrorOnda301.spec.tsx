import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { toast } from "sonner";
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { PizzaCatalog } from "../niches/pizzaria/types";
import { PizzaAdminPanel } from "../niches/pizzaria/components/PizzaAdminPanel";

const TS = "2026-12-18T00:00:00.000Z";

function catalogFor(businessId: string, flavorName: string): PizzaCatalog {
  return {
    config: {
      id: `config-${businessId}`,
      business_id: businessId,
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
        id: `flavor-${businessId}`,
        business_id: businessId,
        name: flavorName,
        description: null,
        base_price: 45,
        is_available: true,
        is_vegetarian: false,
        is_vegan: false,
        is_spicy: false,
        allergens: [],
        ingredients: [],
        display_order: 0,
        created_at: TS,
        updated_at: TS,
      },
    ],
    edges: [],
    doughs: [],
  };
}

const getCatalog = vi.fn();
const setAvailability = vi.fn(async () => undefined);

vi.mock("@/core/business/niches/pizzaria/PizzaAdminService", () => ({
  PizzaAdminService: {
    getCatalog: (...args: unknown[]) => getCatalog(...args),
    upsertFlavor: vi.fn(),
    upsertSize: vi.fn(),
    upsertEdge: vi.fn(),
    upsertDough: vi.fn(),
    upsertConfig: vi.fn(),
    setAvailability: (...args: unknown[]) => setAvailability(...(args as [])),
  },
}));

vi.mock("sonner", () => ({
  toast: { success: vi.fn(), error: vi.fn(), warning: vi.fn() },
}));

describe("PizzaAdminPanel — erro de carga honesto (onda 301A)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    setAvailability.mockResolvedValue(undefined);
  });

  it("erro inicial mostra alerta com retry e o retry limpa o erro ao carregar", async () => {
    getCatalog
      .mockRejectedValueOnce(new Error("rede caiu"))
      .mockResolvedValueOnce(catalogFor("business-1", "Calabresa"));

    render(<PizzaAdminPanel businessId="business-1" userId="user-1" />);

    expect(await screen.findByRole("alert")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /tentar novamente/i }));

    expect(await screen.findByText("Calabresa")).toBeInTheDocument();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("trocar de negócio após erro não fica preso no erro do negócio anterior", async () => {
    getCatalog
      .mockRejectedValueOnce(new Error("rede caiu"))
      .mockResolvedValueOnce(catalogFor("business-2", "Margherita"));

    const { rerender } = render(
      <PizzaAdminPanel businessId="business-1" userId="user-1" />,
    );
    expect(await screen.findByRole("alert")).toBeInTheDocument();

    rerender(<PizzaAdminPanel businessId="business-2" userId="user-1" />);

    expect(await screen.findByText("Margherita")).toBeInTheDocument();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("trocar de negócio não mantém catálogo anterior editável enquanto carrega", async () => {
    let resolveSecond: (value: PizzaCatalog) => void = () => undefined;
    getCatalog
      .mockResolvedValueOnce(catalogFor("business-1", "Calabresa"))
      .mockImplementationOnce(
        () =>
          new Promise<PizzaCatalog>((resolve) => {
            resolveSecond = resolve;
          }),
      );

    const { rerender } = render(
      <PizzaAdminPanel businessId="business-1" userId="user-1" />,
    );
    expect(await screen.findByText("Calabresa")).toBeInTheDocument();

    rerender(<PizzaAdminPanel businessId="business-2" userId="user-1" />);

    await waitFor(() =>
      expect(screen.queryByText("Calabresa")).not.toBeInTheDocument(),
    );
    resolveSecond(catalogFor("business-2", "Margherita"));
    expect(await screen.findByText("Margherita")).toBeInTheDocument();
  });

  it("falha ao recarregar após salvar status não derruba o painel nem finge sucesso limpo", async () => {
    getCatalog
      .mockResolvedValueOnce(catalogFor("business-1", "Calabresa"))
      .mockRejectedValueOnce(new Error("rede caiu"));

    render(<PizzaAdminPanel businessId="business-1" userId="user-1" />);
    expect(await screen.findByText("Calabresa")).toBeInTheDocument();

    fireEvent.click(
      screen.getByRole("switch", { name: /desativar disponibilidade de calabresa/i }),
    );

    await waitFor(() => expect(toast.warning).toHaveBeenCalledTimes(1));
    expect(toast.success).not.toHaveBeenCalled();
    // Catálogo conhecido continua visível; erro de refresh ≠ painel de erro.
    expect(screen.getByText("Calabresa")).toBeInTheDocument();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });
});
