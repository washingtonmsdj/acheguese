import { describe, expect, it, vi } from "vitest";

import type { SupabaseBrokerClient } from "@/core/infrastructure/edge-functions/edgeFunctionBroker";
import { DriverRideHistoryReadService } from "../DriverRideHistoryReadService";

/**
 * Onda 347B (Mobilidade1) — incremento sobre a 297B (que já fez payload/linha
 * malformada lançarem): ainda passavam timestamp qualquer (sem hora,
 * 30/02, 'ontem'), id/origem só-espaços, id duplicado e paginação
 * NaN/negativa enviada ao broker. Leitura sem prova lança,
 * quem chama (`getRidesByDriverProfile`, Promise.all) propaga erro/retry.
 * Vazio provado continua `[]`; dinheiro continua no SSOT `parseFareMoney`.
 */

function brokerClient(payload: unknown) {
  const invoke = vi.fn(async () => ({ data: { data: payload }, error: null }));
  return {
    client: { functions: { invoke } } as unknown as SupabaseBrokerClient,
    invoke,
  };
}

function historyRow(overrides: Record<string, unknown> = {}) {
  return {
    id: "ride-1",
    status: "completed",
    ride_mode: "motoboy",
    created_at: "2026-12-10T10:00:00.000Z",
    updated_at: "2026-12-10T11:00:00.000Z",
    completed_at: "2026-12-10T10:30:00.000Z",
    origin: "Nordeste de Amaralina",
    destination: "Santa Cruz",
    location_precision: "region_label",
    feedback_roles: ["customer"],
    final_price: 42.5,
    actual_fare: null,
    suggested_price: null,
    payment_method: "pix",
    ...overrides,
  };
}

describe("onda347b — histórico do motorista fail-closed (erro ≠ vazio)", () => {
  it("payload sem lista provada lança, não afirma 'sem corridas'", async () => {
    for (const payload of [{}, { rides: null }, { rides: "ride-1" }, null]) {
      const { client } = brokerClient(payload);
      await expect(DriverRideHistoryReadService.list({}, client)).rejects.toThrow(
        /no rides list/,
      );
    }
  });

  it("vazio provado continua [] e linha válida mapeia intacta", async () => {
    const empty = brokerClient({ rides: [] });
    await expect(DriverRideHistoryReadService.list({}, empty.client)).resolves.toEqual([]);

    const { client } = brokerClient({ rides: [historyRow()] });
    const rows = await DriverRideHistoryReadService.list({}, client);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      id: "ride-1",
      type: "entrega",
      final_price: 42.5,
      feedback_roles: ["customer"],
      passenger: { name: "Cliente" },
    });
  });

  it("linha inválida lança com índice em vez de sumir do histórico", async () => {
    const invalidRows: Record<string, unknown>[] = [
      historyRow({ id: "   " }),
      historyRow({ status: "" }),
      historyRow({ origin: "  " }),
      historyRow({ destination: null }),
      historyRow({ location_precision: "exact" }),
      historyRow({ ride_mode: 42 }),
      historyRow({ feedback_roles: ["driver"] }),
      historyRow({ feedback_roles: "customer" }),
      historyRow({ payment_method: "  " }),
    ];
    for (const row of invalidRows) {
      const { client } = brokerClient({ rides: [historyRow({ id: "ok" }), row] });
      await expect(DriverRideHistoryReadService.list({}, client)).rejects.toThrow(
        /malformed ride row \(index 1\)/,
      );
    }
  });

  it("timestamp sem prova lança: sem hora, 30/02, só-espaços e opcional presente inválido", async () => {
    const invalidRows: Record<string, unknown>[] = [
      historyRow({ created_at: "2026-12-10" }),
      historyRow({ updated_at: "2026-02-30T10:00:00.000Z" }),
      historyRow({ created_at: "   " }),
      historyRow({ completed_at: "ontem" }),
      historyRow({ delivered_at: "2026-12-10T25:00:00.000Z" }),
      historyRow({ departure_time: 123 }),
    ];
    for (const row of invalidRows) {
      const { client } = brokerClient({ rides: [row] });
      await expect(DriverRideHistoryReadService.list({}, client)).rejects.toThrow(
        /malformed ride row \(index 0\)/,
      );
    }
    // Opcional ausente é ausência legítima, não corrupção.
    const { client } = brokerClient({
      rides: [historyRow({ completed_at: null, delivered_at: undefined, departure_time: null })],
    });
    const rows = await DriverRideHistoryReadService.list({}, client);
    expect(rows[0].completed_at).toBeNull();
    expect(rows[0].delivered_at).toBeNull();
  });

  it("id duplicado é corrupção de leitura, não duas corridas", async () => {
    const { client } = brokerClient({ rides: [historyRow(), historyRow()] });
    await expect(DriverRideHistoryReadService.list({}, client)).rejects.toThrow(/duplicado/);
  });

  it("paginação não provada recusa antes de consultar o broker", async () => {
    for (const options of [
      { limit: 0 },
      { limit: -1 },
      { limit: 1.5 },
      { limit: Number.NaN },
      { offset: -1 },
      { offset: 0.5 },
    ]) {
      const { client, invoke } = brokerClient({ rides: [] });
      await expect(DriverRideHistoryReadService.list(options, client)).rejects.toThrow(
        /paginação.*não provada/,
      );
      expect(invoke).not.toHaveBeenCalled();
    }
  });
});
