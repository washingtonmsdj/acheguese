import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

vi.mock("../hooks/useBusinessOrderDeliveryTracking", () => ({
  useBusinessOrderDeliveryTracking: () => ({
    ride: null,
    hasTracking: false,
    isActive: false,
    isLoading: false,
    isError: false,
    refetch: vi.fn(),
  }),
}));

import { BusinessOrdersPanel } from "./BusinessOrdersPanel";
import type { BusinessOrderListItem } from "@/core/mobility/delivery/services/businessOrderView";

const item = (over: Partial<BusinessOrderListItem> = {}): BusinessOrderListItem => ({
  id: "order-1042abcdef",
  shortId: "order-10",
  createdAt: "2026-12-12T10:00:00.000Z",
  logisticsStatus: "picked_up",
  logisticsLabel: "Coletado pelo motoboy",
  financialStatus: "paid",
  financialLabel: "Pago",
  total: 60,
  itemCount: 2,
  isOpen: true,
  isDelivered: false,
  ...over,
});

describe("BusinessOrdersPanel (onda entregas-4)", () => {
  it("lista pedidos e o detalhe mostra resumo + tracking sem entrega", () => {
    render(<BusinessOrdersPanel orders={[item()]} />);
    // Rotulo aparece na lista e no selo do detalhe.
    expect(screen.getAllByText("Coletado pelo motoboy").length).toBeGreaterThanOrEqual(2);
    expect(screen.getByText(/Total:/)).toBeTruthy();
    expect(
      screen.getByText("Nenhuma entrega vinculada a este pedido ainda."),
    ).toBeTruthy();
  });

  it("empresa sem pedidos declara o vazio, sem inventar pedido", () => {
    render(<BusinessOrdersPanel orders={[]} />);
    expect(screen.getByText("Nenhum pedido da empresa ainda.")).toBeTruthy();
  });

  it("filtro Concluidas esconde pedido aberto e declara filtro vazio", () => {
    render(<BusinessOrdersPanel orders={[item()]} />);
    fireEvent.click(screen.getByRole("button", { name: "Concluídas" }));
    expect(screen.getByText("Nenhum pedido neste filtro.")).toBeTruthy();
  });

  it("erro de leitura aparece em PT, sem mensagem crua", () => {
    render(<BusinessOrdersPanel orders={[]} isError />);
    expect(
      screen.getByText(/Não foi possível carregar os pedidos da empresa/),
    ).toBeTruthy();
  });

  it("total sujo (null) nao aparece na lista nem no detalhe", () => {
    render(<BusinessOrdersPanel orders={[item({ total: null })]} />);
    expect(screen.queryByText(/Total:/)).toBeNull();
    expect(screen.queryByText(/R\$/)).toBeNull();
  });
});
