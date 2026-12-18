import { act, fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { NeighborhoodManager } from "../components/delivery/NeighborhoodManager";
import { judgeNeighborhoodForm } from "../components/delivery/neighborhoodFormValues";
import type { DeliveryArea } from "@/core/business/services/GastronomyDeliveryAreaService";

const state = vi.hoisted(() => ({
  neighborhoods: undefined as unknown,
  isLoading: false,
  error: null as Error | null,
  refetch: vi.fn(),
  addNeighborhood: vi.fn(),
  addNeighborhoodAsync: vi.fn(),
  deleteNeighborhoodAsync: vi.fn(),
  deleteNeighborhood: vi.fn(),
  isAdding: false,
  isDeleting: false,
}));

vi.mock("../hooks", () => ({
  useDeliveryNeighborhoods: () => state,
}));

const area = {
  id: "area-1",
  business_id: "biz-1",
  name: "Centro",
  description: null,
  delivery_fee: 7.5,
  minimum_order_value: 20,
  estimated_time_min: 40,
  is_active: true,
  created_at: "",
  updated_at: "",
} as unknown as DeliveryArea;

const baseFields = {
  neighborhood_name: "Jardins",
  city: "São Paulo",
  state: "SP",
  custom_delivery_fee: "",
  custom_minimum_order: "",
  custom_estimated_time: "",
};

describe("juiz do bairro (onda 291A)", () => {
  it("vazio customizado e ausencia; 0 e zero; virgula BR nao trunca", () => {
    const empty = judgeNeighborhoodForm(baseFields);
    expect(empty.ok && empty.data.custom_delivery_fee).toBeUndefined();

    const judged = judgeNeighborhoodForm({
      ...baseFields,
      custom_delivery_fee: "5,50",
      custom_minimum_order: "0",
      custom_estimated_time: "35",
    });
    expect(judged.ok && judged.data).toMatchObject({
      custom_delivery_fee: 5.5,
      custom_minimum_order: 0,
      custom_estimated_time: 35,
    });
  });

  it("negativo, >2 casas, tempo fracionario e UF invalida bloqueiam", () => {
    for (const patch of [
      { custom_delivery_fee: "-1" },
      { custom_delivery_fee: "1,999" },
      { custom_minimum_order: "abc" },
      { custom_estimated_time: "30.5" },
      { custom_estimated_time: "0" },
      { state: "S" },
      { state: "S1" },
      { neighborhood_name: "   " },
      { city: " " },
    ]) {
      expect(judgeNeighborhoodForm({ ...baseFields, ...patch }).ok).toBe(false);
    }
  });

  it("nome/cidade vao aparados e UF maiuscula", () => {
    const judged = judgeNeighborhoodForm({
      ...baseFields,
      neighborhood_name: "  Jardins  ",
      state: "sp",
    });
    expect(judged.ok && judged.data.neighborhood_name).toBe("Jardins");
    expect(judged.ok && judged.data.state).toBe("SP");
  });
});

describe("NeighborhoodManager (onda 291A)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    state.neighborhoods = [];
    state.isLoading = false;
    state.error = null;
  });

  it("erro de leitura nao vira 'nenhum bairro': alerta com retry", () => {
    state.neighborhoods = undefined;
    state.error = new Error("boom");
    render(<NeighborhoodManager area={area} onClose={vi.fn()} />);
    expect(screen.getByRole("alert")).toHaveTextContent(
      /Não foi possível carregar os bairros/,
    );
    expect(screen.queryByText(/Nenhum bairro cadastrado/)).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: /Tentar novamente/ }));
    expect(state.refetch).toHaveBeenCalledTimes(1);
  });

  it("taxa customizada 0 aparece como badge (gratis, nao heranca)", () => {
    state.neighborhoods = [
      {
        id: "n1",
        delivery_area_id: "area-1",
        neighborhood_name: "Jardins",
        city: "São Paulo",
        state: "SP",
        custom_delivery_fee: 0,
        custom_minimum_order: null,
        custom_estimated_time: null,
        is_active: true,
        created_at: "",
        updated_at: "",
      },
    ];
    render(<NeighborhoodManager area={area} onClose={vi.fn()} />);
    expect(screen.getByText(/Taxa:/)).toHaveTextContent(/0,00/);
  });

  it("invalido bloqueia sem chamar mutation; valido so fecha no sucesso", async () => {
    let confirmSave: () => void = () => {};
    state.addNeighborhoodAsync.mockImplementation(() => new Promise<void>((resolve) => { confirmSave = resolve; }));
    render(<NeighborhoodManager area={area} onClose={vi.fn()} />);
    fireEvent.click(screen.getByRole("button", { name: /Adicionar Bairro/ }));
    fireEvent.change(screen.getByLabelText(/Nome do Bairro/), {
      target: { value: "Jardins" },
    });
    fireEvent.change(screen.getByLabelText(/Cidade/), {
      target: { value: "São Paulo" },
    });
    fireEvent.change(screen.getByLabelText(/Estado/), {
      target: { value: "SP" },
    });
    fireEvent.change(screen.getByLabelText(/Taxa \(R\$\)/), {
      target: { value: "-5" },
    });
    fireEvent.click(screen.getByRole("button", { name: /^Adicionar Bairro$/ }));
    expect(state.addNeighborhoodAsync).not.toHaveBeenCalled();
    expect(screen.getByRole("alert")).toHaveTextContent(/Taxa customizada/);

    fireEvent.change(screen.getByLabelText(/Taxa \(R\$\)/), {
      target: { value: "5,50" },
    });
    fireEvent.click(screen.getByRole("button", { name: /^Adicionar Bairro$/ }));
    expect(state.addNeighborhoodAsync).toHaveBeenCalledWith(
      expect.objectContaining({ custom_delivery_fee: 5.5 }),
    );
    // Sem sucesso confirmado o form continua aberto com os dados.
    expect(screen.getByLabelText(/Nome do Bairro/)).toHaveValue("Jardins");

    await act(async () => { confirmSave(); });
    expect(screen.queryByLabelText(/Nome do Bairro/)).toBeNull();
  });
});
