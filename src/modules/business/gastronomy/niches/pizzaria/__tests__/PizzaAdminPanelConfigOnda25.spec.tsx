import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { PizzaAdminPanel } from "../components/PizzaAdminPanel";
import type { PizzaCatalog } from "../types";

const getCatalog = vi.fn();
const upsertConfig = vi.fn();
const upsertSize = vi.fn();

vi.mock("@/core/business/niches/pizzaria/PizzaAdminService", () => ({
  PizzaAdminService: {
    getCatalog: (...args: unknown[]) => getCatalog(...args),
    upsertConfig: (...args: unknown[]) => upsertConfig(...args),
    upsertSize: (...args: unknown[]) => upsertSize(...args),
    upsertFlavor: vi.fn(),
    upsertEdge: vi.fn(),
    upsertDough: vi.fn(),
    setAvailability: vi.fn(),
  },
}));

const TS = "2026-12-17T00:00:00.000Z";

function makeCatalog(isActive: boolean): PizzaCatalog {
  return {
    config: {
      id: "config-1",
      business_id: "business-1",
      default_price_rule: "average_price",
      allow_half_half: true,
      allow_three_flavors: false,
      allow_four_flavors: false,
      is_active: isActive,
      created_at: TS,
      updated_at: TS,
    },
    sizes: [],
    flavors: [],
    edges: [],
    doughs: [],
  };
}

describe("PizzaAdminPanel — salvar configuração do nicho (onda 25)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    upsertConfig.mockResolvedValue({});
    upsertSize.mockResolvedValue({});
  });

  it("salva a config sem exigir nome residual e preserva is_active=false", async () => {
    getCatalog.mockResolvedValue(makeCatalog(false));
    render(<PizzaAdminPanel businessId="business-1" userId="user-1" />);

    // Primeiro "Editar" é o das configurações do nicho; nenhum diálogo de
    // item foi aberto antes, então formData.name está vazio.
    const editButtons = await screen.findAllByRole("button", { name: "Editar" });
    fireEvent.click(editButtons[0]);
    fireEvent.click(await screen.findByRole("button", { name: "Salvar" }));

    await waitFor(() => expect(upsertConfig).toHaveBeenCalledTimes(1));
    expect(upsertConfig).toHaveBeenCalledWith(
      "business-1",
      expect.objectContaining({
        default_price_rule: "average_price",
        allow_half_half: true,
        allow_three_flavors: false,
        allow_four_flavors: false,
        is_active: false,
      }),
      "user-1",
    );
  });

  it("preserva is_active=true ao salvar a config", async () => {
    getCatalog.mockResolvedValue(makeCatalog(true));
    render(<PizzaAdminPanel businessId="business-1" userId="user-1" />);

    const editButtons = await screen.findAllByRole("button", { name: "Editar" });
    fireEvent.click(editButtons[0]);
    fireEvent.click(await screen.findByRole("button", { name: "Salvar" }));

    await waitFor(() => expect(upsertConfig).toHaveBeenCalledTimes(1));
    expect(upsertConfig).toHaveBeenCalledWith(
      "business-1",
      expect.objectContaining({ is_active: true }),
      "user-1",
    );
  });

  it("item sem nome continua bloqueado (validação não foi removida)", async () => {
    getCatalog.mockResolvedValue(makeCatalog(true));
    render(<PizzaAdminPanel businessId="business-1" userId="user-1" />);

    const addButtons = await screen.findAllByRole("button", { name: "Adicionar" });
    fireEvent.click(addButtons[0]); // Tamanhos
    fireEvent.click(await screen.findByRole("button", { name: "Criar" }));

    // Sem nome, nada é gravado.
    await waitFor(() => expect(screen.getByLabelText("Nome")).toBeTruthy());
    expect(upsertSize).not.toHaveBeenCalled();
  });
});
