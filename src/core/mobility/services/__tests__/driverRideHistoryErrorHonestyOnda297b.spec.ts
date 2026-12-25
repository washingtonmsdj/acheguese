import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/core/infrastructure/edge-functions/edgeFunctionBroker", () => ({
  invokeSupabaseBroker: vi.fn(),
}));

import { invokeSupabaseBroker } from "@/core/infrastructure/edge-functions/edgeFunctionBroker";
import { DriverRideHistoryReadService } from "../DriverRideHistoryReadService";

const mockedBroker = vi.mocked(invokeSupabaseBroker);

function historyRow(overrides: Record<string, unknown> = {}) {
  return {
    id: "ride-1",
    status: "completed",
    ride_mode: "motoboy",
    created_at: "2026-12-10T10:00:00.000Z",
    updated_at: "2026-12-10T11:00:00.000Z",
    completed_at: null,
    delivered_at: "2026-12-10T10:30:00.000Z",
    departure_time: null,
    origin: "Nordeste de Amaralina",
    destination: "Santa Cruz",
    location_precision: "region_label",
    feedback_roles: ["customer"],
    final_price: 50,
    actual_fare: null,
    suggested_price: null,
    payment_method: "pix",
    ...overrides,
  };
}

describe("histórico do motorista/entrega: erro != vazio (onda297b)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("payload sem lista de corridas lança, nunca vira [] (sem histórico)", async () => {
    mockedBroker.mockResolvedValue({} as never);
    await expect(DriverRideHistoryReadService.list()).rejects.toThrow(
      "no rides list",
    );
    mockedBroker.mockResolvedValue({ rides: null } as never);
    await expect(DriverRideHistoryReadService.list()).rejects.toThrow(
      "no rides list",
    );
  });

  it("linha malformada lança em vez de descartar e afirmar histórico menor", async () => {
    mockedBroker.mockResolvedValue({
      rides: [historyRow(), historyRow({ id: "ride-2", origin: null })],
    } as never);
    await expect(DriverRideHistoryReadService.list()).rejects.toThrow(
      "malformed ride row",
    );
    mockedBroker.mockResolvedValue({ rides: ["lixo"] } as never);
    await expect(DriverRideHistoryReadService.list()).rejects.toThrow(
      "malformed ride row",
    );
  });

  it("linha sem redação comprovada lança: não exibe nem esconde em silêncio", async () => {
    mockedBroker.mockResolvedValue({
      rides: [historyRow({ location_precision: "exact_address" })],
    } as never);
    await expect(DriverRideHistoryReadService.list()).rejects.toThrow(
      "malformed ride row",
    );
  });

  it("opcional presente inválido lança em vez de virar ausência/classificação inventada", async () => {
    mockedBroker.mockResolvedValue({
      rides: [historyRow({ ride_mode: 123 })],
    } as never);
    await expect(DriverRideHistoryReadService.list()).rejects.toThrow(
      "malformed ride row",
    );
    mockedBroker.mockResolvedValue({
      rides: [historyRow({ feedback_roles: ["customer", "admin"] })],
    } as never);
    await expect(DriverRideHistoryReadService.list()).rejects.toThrow(
      "malformed ride row",
    );
    mockedBroker.mockResolvedValue({
      rides: [historyRow({ delivered_at: 123 })],
    } as never);
    await expect(DriverRideHistoryReadService.list()).rejects.toThrow(
      "malformed ride row",
    );
  });

  it("lista vazia comprovada continua []", async () => {
    mockedBroker.mockResolvedValue({ rides: [] } as never);
    await expect(DriverRideHistoryReadService.list()).resolves.toEqual([]);
  });

  it("linhas válidas mapeiam normalmente (entrega, ausência opcional, dinheiro sujo = ausência)", async () => {
    mockedBroker.mockResolvedValue({
      rides: [
        historyRow(),
        historyRow({
          id: "ride-2",
          ride_mode: null,
          feedback_roles: [],
          final_price: -30,
          payment_method: null,
        }),
      ],
    } as never);
    const rows = await DriverRideHistoryReadService.list();
    expect(rows).toHaveLength(2);
    expect(rows[0].type).toBe("entrega");
    expect(rows[0].passenger).toEqual({ name: "Cliente" });
    expect(rows[0].feedback_roles).toEqual(["customer"]);
    expect(rows[1].type).toBe("viagem");
    expect(rows[1].ride_mode).toBeNull();
    expect(rows[1].final_price).toBeNull();
    expect(rows[1].payment_method).toBeNull();
  });
});
