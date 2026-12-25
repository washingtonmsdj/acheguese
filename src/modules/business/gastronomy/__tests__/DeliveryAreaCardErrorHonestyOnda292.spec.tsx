import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({
  neighborhoods: undefined as unknown,
  isLoading: false,
  error: null as Error | null,
}));

vi.mock("../hooks", () => ({
  useDeliveryNeighborhoods: () => state,
}));

import { DeliveryAreaCard } from "../components/delivery/DeliveryAreaCard";
import type { DeliveryArea } from "@/core/business/services/GastronomyDeliveryAreaService";

const area = {
  id: "area-1",
  name: "Centro",
  description: null,
  delivery_fee: 7.5,
  minimum_order_value: null,
  estimated_time_min: 40,
  is_active: true,
} as unknown as DeliveryArea;

function renderCard() {
  return render(
    <DeliveryAreaCard
      area={area}
      onEdit={vi.fn()}
      onDelete={vi.fn()}
      onManageNeighborhoods={vi.fn()}
    />,
  );
}

describe("DeliveryAreaCard (onda 292A)", () => {
  beforeEach(() => {
    state.neighborhoods = [];
    state.isLoading = false;
    state.error = null;
  });

  it("erro de leitura nao vira '0 bairro(s)': alerta e sem botao de expandir", () => {
    state.neighborhoods = undefined;
    state.error = new Error("boom");
    renderCard();
    expect(screen.getByRole("alert")).toHaveTextContent(
      /Não foi possível carregar os bairros/,
    );
    expect(screen.queryByText(/0 bairro\(s\)/)).toBeNull();
    expect(screen.queryByRole("button", { name: /Ver bairros/ })).toBeNull();
    // Gestor ainda consegue abrir o gerenciador (que tem retry proprio).
    expect(
      screen.getByRole("button", { name: /Gerenciar Bairros/ }),
    ).toBeTruthy();
  });

  it("vazio real continua '0 bairro(s)' e expandido diz nenhum cadastrado", () => {
    renderCard();
    expect(screen.getByText("0 bairro(s)")).toBeTruthy();
    expect(screen.queryByRole("alert")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: /Ver bairros/ }));
    expect(screen.getByText("Nenhum bairro cadastrado")).toBeTruthy();
  });

  it("com bairros mostra contagem e nomes ao expandir", () => {
    state.neighborhoods = [
      { id: "n1", neighborhood_name: "Pituba" },
      { id: "n2", neighborhood_name: "Itaigara" },
    ];
    renderCard();
    expect(screen.getByText("2 bairro(s)")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: /Ver bairros/ }));
    expect(screen.getByText("Pituba")).toBeTruthy();
    expect(screen.getByText("Itaigara")).toBeTruthy();
  });
});
