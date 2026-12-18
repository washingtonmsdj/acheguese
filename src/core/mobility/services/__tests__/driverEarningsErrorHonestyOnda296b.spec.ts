import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/integrations/supabase", () => ({ supabase: { from: vi.fn() } }));
vi.mock("@/shared/utils/logger", () => ({
  logger: { error: vi.fn(), warn: vi.fn(), info: vi.fn() },
}));
vi.mock("@/core/profiles/services/ProfileService", () => ({
  profileService: {
    getProfileById: vi.fn(),
    getProfileByType: vi.fn(),
    getActiveProfile: vi.fn(),
  },
}));
vi.mock("@/core/mobility/services/RideRatingService", () => ({
  RideRatingService: { getSummary: vi.fn() },
}));
vi.mock("@/core/infrastructure/edge-functions/edgeFunctionBroker", () => ({
  invokeSupabaseBroker: vi.fn(),
}));

import { invokeSupabaseBroker } from "@/core/infrastructure/edge-functions/edgeFunctionBroker";
import { DriverEarningsReadService } from "../DriverEarningsReadService";
import { getDriverEarnings } from "../MobilityServiceDriverQueries";

const mockedBroker = vi.mocked(invokeSupabaseBroker);

function earningRow(overrides: Record<string, unknown> = {}) {
  return {
    created_at: "2026-12-10T10:00:00.000Z",
    updated_at: "2026-12-10T11:00:00.000Z",
    completed_at: "2026-12-10T10:30:00.000Z",
    final_price: 50,
    actual_fare: null,
    ...overrides,
  };
}

describe("ganhos do motorista: erro != vazio (onda296b)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("payload sem lista de ganhos lança, nunca vira []/R$0", async () => {
    mockedBroker.mockResolvedValue({} as never);
    await expect(DriverEarningsReadService.list("driver-1")).rejects.toThrow(
      "payload de ganhos sem lista provada",
    );
    mockedBroker.mockResolvedValue({ earnings: null } as never);
    await expect(DriverEarningsReadService.total("driver-1")).rejects.toThrow(
      "payload de ganhos sem lista provada",
    );
  });

  it("linha malformada lança em vez de descartar e subnotificar o total", async () => {
    mockedBroker.mockResolvedValue({
      earnings: [earningRow(), earningRow({ created_at: null })],
    } as never);
    await expect(DriverEarningsReadService.total("driver-1")).rejects.toThrow(
      "linha de ganhos 1 inválida",
    );
    mockedBroker.mockResolvedValue({
      earnings: [earningRow({ completed_at: 123 })],
    } as never);
    await expect(DriverEarningsReadService.list("driver-1")).rejects.toThrow(
      "linha de ganhos 0 inválida",
    );
  });

  it("lista vazia comprovada continua [] e total 0", async () => {
    mockedBroker.mockResolvedValue({ earnings: [] } as never);
    await expect(DriverEarningsReadService.list("driver-1")).resolves.toEqual([]);
    await expect(DriverEarningsReadService.total("driver-1")).resolves.toBe(0);
  });

  it("linhas válidas somam normalmente (dinheiro sujo segue ausência)", async () => {
    mockedBroker.mockResolvedValue({
      earnings: [
        earningRow({ final_price: 50 }),
        earningRow({ final_price: -30, actual_fare: 20, completed_at: null }),
      ],
    } as never);
    await expect(DriverEarningsReadService.total("driver-1")).resolves.toBe(70);
  });

  it("wrapper getDriverEarnings propaga falha, nunca afirma sem ganhos", async () => {
    mockedBroker.mockRejectedValue(new Error("broker down"));
    await expect(getDriverEarnings("driver-1")).rejects.toThrow("broker down");
    mockedBroker.mockResolvedValue({ earnings: [earningRow()] } as never);
    await expect(getDriverEarnings("driver-1")).resolves.toHaveLength(1);
  });
});
