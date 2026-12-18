/**
 * Onda 331B — Mobilidade-1: pedidos da empresa com identidade em branco.
 *
 * `business_data_id` ""/"   " escapava do fallback `??` da tela e o hook
 * desabilitava a query devolvendo orders=[] + isError=false: o painel
 * afirmava "Nenhum pedido da empresa ainda" sem nunca ter consultado
 * (desconhecido apresentado como vazio). Id em branco e fail-closed
 * (erro, sem consulta); vazio so quando a leitura provou vazio.
 */
import type { ReactNode } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, renderHook, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const listOrdersBySource = vi.fn();
const outletBusiness = vi.hoisted(() => ({
  current: {} as Record<string, unknown>,
}));

vi.mock("@/core/mobility/delivery/services/OrderDeliverySSOTService", () => ({
  OrderDeliverySSOTService: {
    listOrdersBySource: (...args: unknown[]) => listOrdersBySource(...args),
  },
}));

vi.mock("react-router-dom", () => ({
  useOutletContext: () => ({ business: outletBusiness.current }),
}));

vi.mock("react-helmet-async", () => ({
  Helmet: ({ children }: { children?: ReactNode }) => <>{children}</>,
}));

vi.mock("../../components/BusinessOrdersPanel", () => ({
  BusinessOrdersPanel: () => <div data-testid="panel" />,
}));

import { useBusinessOrders } from "../useBusinessOrders";
import BusinessOrdersScreen from "../../pages/BusinessOrdersScreen";

function wrapper({ children }: { children: ReactNode }) {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return <QueryClientProvider client={client}>{children}</QueryClientProvider>;
}

beforeEach(() => {
  listOrdersBySource.mockReset();
  listOrdersBySource.mockResolvedValue({ success: true, data: [] });
});

describe("useBusinessOrders — identidade em branco (onda 331B)", () => {
  it.each([[""], ["   "], [null], [undefined]])(
    "id %j: erro fail-closed, sem consultar e sem afirmar vazio",
    (businessId) => {
      const { result } = renderHook(() => useBusinessOrders(businessId), {
        wrapper,
      });
      expect(result.current.isError).toBe(true);
      expect(result.current.isLoading).toBe(false);
      expect(result.current.orders).toEqual([]);
      expect(listOrdersBySource).not.toHaveBeenCalled();
    },
  );

  it("id valido com espacos consulta o id aparado e vazio provado nao e erro", async () => {
    const { result } = renderHook(() => useBusinessOrders("  biz-1  "), {
      wrapper,
    });
    await waitFor(() => expect(result.current.isLoading).toBe(false));
    expect(listOrdersBySource).toHaveBeenCalledWith("business", "biz-1", {
      limit: 100,
    });
    expect(result.current.isError).toBe(false);
    expect(result.current.orders).toEqual([]);
  });

  it("opt-out explicito (enabled:false) com id em branco nao e falha", () => {
    const { result } = renderHook(
      () => useBusinessOrders("", { enabled: false }),
      { wrapper },
    );
    expect(result.current.isError).toBe(false);
    expect(listOrdersBySource).not.toHaveBeenCalled();
  });

  it("tela: business_data_id em branco cai para business.id", async () => {
    outletBusiness.current = {
      id: "biz-9",
      business_data_id: "   ",
      name: "Loja",
    };
    render(<BusinessOrdersScreen />, { wrapper });
    await waitFor(() =>
      expect(listOrdersBySource).toHaveBeenCalledWith("business", "biz-9", {
        limit: 100,
      }),
    );
  });
});
