/**
 * Onda 344B — Mobilidade-1: truncamento silencioso dos pedidos da empresa.
 *
 * O hook pedia limit:100 e o painel apresentava a amostra como historico
 * completo: pedido 101+ sumia sem declaracao e "Nenhum pedido neste
 * filtro" afirmava ausencia quando so a amostra dos 100 mais recentes
 * nao tinha o filtro. Sentinela limit+1 prova truncamento (exatamente
 * 100 nao e truncado); payload fora do contrato e erro, nunca vazio.
 */
import type { ReactNode } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, renderHook, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const listOrdersBySource = vi.fn();

vi.mock("@/core/mobility/delivery/services/OrderDeliverySSOTService", () => ({
  OrderDeliverySSOTService: {
    listOrdersBySource: (...args: unknown[]) => listOrdersBySource(...args),
  },
}));

vi.mock("../useBusinessOrderDeliveryTracking", () => ({
  useBusinessOrderDeliveryTracking: () => ({
    ride: null,
    isLoading: false,
    isError: false,
  }),
}));

vi.mock("../../components/BusinessOrderDeliveryTrackingCard", () => ({
  BusinessOrderDeliveryTrackingCard: () => null,
}));

import {
  BUSINESS_ORDERS_PAGE_LIMIT,
  useBusinessOrders,
} from "../useBusinessOrders";
import { BusinessOrdersPanel } from "../../components/BusinessOrdersPanel";
import type { BusinessOrderListItem } from "@/core/mobility/delivery/services/businessOrderView";

function wrapper({ children }: { children: ReactNode }) {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return <QueryClientProvider client={client}>{children}</QueryClientProvider>;
}

function rawOrder(index: number) {
  return {
    id: `order-${String(index).padStart(4, "0")}`,
    created_at: "2026-12-18T10:00:00.000Z",
    logistics_status: "pending",
    financial_status: "pending_payment",
    financial_breakdown: { order_total: 10 },
    items: [],
  };
}

function listItem(index: number): BusinessOrderListItem {
  return {
    id: `order-${index}`,
    shortId: `order-${index}`,
    createdAt: "2026-12-18T10:00:00.000Z",
    logisticsStatus: "pending" as BusinessOrderListItem["logisticsStatus"],
    logisticsLabel: "Aguardando confirmação",
    financialStatus: "pending_payment" as BusinessOrderListItem["financialStatus"],
    financialLabel: "Pagamento pendente",
    total: 10,
    itemCount: 0,
    isOpen: true,
    isDelivered: false,
  };
}

beforeEach(() => {
  listOrdersBySource.mockReset();
});

describe("useBusinessOrders — truncamento provado (onda 344B)", () => {
  it("101 pedidos: pede sentinela, exibe 100, declara truncado e nao vaza o 101o", async () => {
    listOrdersBySource.mockResolvedValue({
      success: true,
      data: Array.from({ length: 101 }, (_, i) => rawOrder(i)),
    });
    const { result } = renderHook(() => useBusinessOrders("biz-1"), {
      wrapper,
    });
    await waitFor(() => expect(result.current.isLoading).toBe(false));
    expect(listOrdersBySource).toHaveBeenCalledWith("business", "biz-1", {
      limit: BUSINESS_ORDERS_PAGE_LIMIT + 1,
    });
    expect(result.current.isTruncated).toBe(true);
    expect(result.current.orders).toHaveLength(BUSINESS_ORDERS_PAGE_LIMIT);
    expect(result.current.rawOrders).toHaveLength(BUSINESS_ORDERS_PAGE_LIMIT);
    expect(
      result.current.orders.some((order) => order.id === "order-0100"),
    ).toBe(false);
    expect(result.current.isError).toBe(false);
  });

  it("exatamente 100 pedidos nao e truncamento (sem falso 'ha mais')", async () => {
    listOrdersBySource.mockResolvedValue({
      success: true,
      data: Array.from({ length: 100 }, (_, i) => rawOrder(i)),
    });
    const { result } = renderHook(() => useBusinessOrders("biz-1"), {
      wrapper,
    });
    await waitFor(() => expect(result.current.isLoading).toBe(false));
    expect(result.current.isTruncated).toBe(false);
    expect(result.current.orders).toHaveLength(100);
  });

  it.each([[null], ["pedidos"], [{ id: "order-1" }]])(
    "payload fora do contrato (%j): erro fail-closed, nunca lista vazia",
    async (data) => {
      listOrdersBySource.mockResolvedValue({ success: true, data });
      const { result } = renderHook(() => useBusinessOrders("biz-1"), {
        wrapper,
      });
      await waitFor(() => expect(result.current.isError).toBe(true));
      expect(result.current.orders).toEqual([]);
      expect(result.current.isTruncated).toBe(false);
    },
  );
});

describe("BusinessOrdersPanel — amostra declarada (onda 344B)", () => {
  it("truncado: aviso de amostra e filtro vazio escopado aos carregados", () => {
    render(
      <BusinessOrdersPanel
        orders={[listItem(1), listItem(2)]}
        isTruncated
      />,
    );
    expect(
      screen.getByText(/Mostrando os 2 pedidos mais recentes/),
    ).toBeTruthy();
    expect(screen.getByText(/pedidos mais antigos fora desta lista/)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Concluídas" }));
    expect(
      screen.getByText(
        "Nenhum pedido neste filtro entre os 2 mais recentes carregados.",
      ),
    ).toBeTruthy();
  });

  it("nao truncado: sem aviso e filtro vazio continua afirmacao provada", () => {
    render(<BusinessOrdersPanel orders={[listItem(1)]} />);
    expect(screen.queryByText(/mais recentes/)).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Concluídas" }));
    expect(screen.getByText("Nenhum pedido neste filtro.")).toBeTruthy();
  });
});
