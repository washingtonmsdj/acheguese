/**
 * Onda 333B — Mobilidade-1: histórico do passageiro sem preço/tipo inventados.
 *
 * `toHistoryItem` fazia `parseFareMoney(final_price) ?? 0` e
 * `estimated_price || 0`: corrida concluída sem preço provado virava
 * R$ 0,00 no card (o "—" fail-closed do RideHistoryList nunca disparava),
 * contra o SSOT fareMoney ("ausência continua null, nunca R$ 0,00 fingido").
 * E `type: "viagem"` era fixo: entrega motoboy era rotulada "Viagem" e o
 * filtro de tipo da tela não tinha como funcionar. Tipo vem de `ride_mode`
 * (SSOT) e o filtro entra no hook, antes de stats/paginação.
 */
import type { ReactNode } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { renderHook, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const getUserRideHistory = vi.fn();

vi.mock("@/core/auth", () => ({
  useAuth: () => ({ user: { id: "passageiro-1" } }),
}));

vi.mock("@/core/mobility/services/mobility.queries", () => ({
  getUserRideHistory: (...args: unknown[]) => getUserRideHistory(...args),
}));

import { useRideHistory } from "../useRideHistory";

function wrapper({ children }: { children: ReactNode }) {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return <QueryClientProvider client={client}>{children}</QueryClientProvider>;
}

const base = {
  passenger_profile_id: "perfil-1",
  origin_address: "Rua A",
  destination_address: "Rua B",
  origin_lat: null,
  origin_lng: null,
  destination_lat: null,
  destination_lng: null,
  created_at: "2026-12-01T12:00:00.000Z",
};

beforeEach(() => {
  getUserRideHistory.mockReset();
  getUserRideHistory.mockResolvedValue([
    // Concluída sem preço final/estimado provado.
    { ...base, id: "sem-preco", status: "completed", ride_mode: "ride" },
    // Entrega motoboy com preço válido.
    {
      ...base,
      id: "entrega",
      status: "completed",
      ride_mode: "motoboy",
      estimated_price: 20,
      final_price: 25.5,
    },
    // Preço inválido (negativo) não é dinheiro.
    {
      ...base,
      id: "invalido",
      status: "cancelled_by_passenger",
      ride_mode: "ride",
      estimated_price: -1,
      final_price: -5,
    },
    // Zero válido continua zero (corrida gratuita provada).
    {
      ...base,
      id: "gratis",
      status: "completed",
      ride_mode: "ride",
      estimated_price: 0,
      final_price: 0,
    },
  ]);
});

describe("useRideHistory — preço/tipo honestos (onda 333B)", () => {
  it("preço ausente/inválido vira null (nunca R$ 0 inventado); zero válido fica 0", async () => {
    const { result } = renderHook(() => useRideHistory(), { wrapper });
    await waitFor(() => expect(result.current.rides).toHaveLength(4));

    const byId = Object.fromEntries(
      result.current.rides.map((ride) => [ride.id, ride]),
    );
    expect(byId["sem-preco"].final_price).toBeNull();
    expect(byId["sem-preco"].price).toBeNull();
    expect(byId["invalido"].final_price).toBeNull();
    expect(byId["invalido"].price).toBeNull();
    expect(byId["entrega"].final_price).toBe(25.5);
    expect(byId["gratis"].final_price).toBe(0);
  });

  it("tipo vem de ride_mode: motoboy é entrega, não viagem", async () => {
    const { result } = renderHook(() => useRideHistory(), { wrapper });
    await waitFor(() => expect(result.current.rides).toHaveLength(4));

    const byId = Object.fromEntries(
      result.current.rides.map((ride) => [ride.id, ride]),
    );
    expect(byId["entrega"].type).toBe("entrega");
    expect(byId["sem-preco"].type).toBe("viagem");
  });

  it("filtro de tipo recorta antes de stats/paginação", async () => {
    const { result } = renderHook(
      () => useRideHistory({ type: "entrega" }, 1, 10),
      { wrapper },
    );
    await waitFor(() => expect(result.current.rides).toHaveLength(1));

    expect(result.current.rides[0].id).toBe("entrega");
    expect(result.current.stats?.total).toBe(1);
    expect(result.current.stats?.totalSpent).toBe(25.5);
  });
});
