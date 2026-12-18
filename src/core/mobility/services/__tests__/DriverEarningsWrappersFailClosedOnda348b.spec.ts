import { beforeEach, describe, expect, it, vi } from "vitest";

const listMock = vi.fn();
const totalMock = vi.fn();

vi.mock("../DriverEarningsReadService", () => ({
  DriverEarningsReadService: {
    list: (...args: unknown[]) => listMock(...args),
    total: (...args: unknown[]) => totalMock(...args),
  },
}));
vi.mock("@/integrations/supabase", () => ({ supabase: { from: vi.fn() } }));
vi.mock("@/core/profiles/services/ProfileService", () => ({ profileService: {} }));
vi.mock("@/shared/utils/logger", () => ({
  logger: { error: vi.fn(), warn: vi.fn(), info: vi.fn(), debug: vi.fn() },
}));
vi.mock("../RideRatingService", () => ({ RideRatingService: {} }));
vi.mock("../MobilityRpcService", () => ({ MobilityRpcService: {} }));
vi.mock("../../utils/driverRegistration", () => ({
  resolveDriverLicenseExpiryState: vi.fn(),
}));
vi.mock("../driverRating", () => ({ normalizeDriverRating: vi.fn() }));
vi.mock("../driverDataSelfService", () => ({
  sanitizeDriverSelfServiceUpdate: vi.fn(),
}));
vi.mock("../driverDataRecord", () => ({ resolveDriverDataRecord: vi.fn() }));

import { getDriverEarnings } from "../MobilityServiceDriverQueries";
import { mobilityService } from "../MobilityRuntimeService";

/**
 * Onda 348B — resíduo da 346B: os wrappers de ganhos engoliam o erro do
 * broker (`[]` / `0`), então falha de leitura virava "sem ganhos" / R$ 0
 * exibido como fato no perfil do motorista. Erro ≠ vazio: propaga; vazio
 * provado continua `[]`, zero provado continua `0`. Identidade em branco
 * e janela não provada recusam antes de consultar (estado amarrado ao dono).
 */
describe("wrappers de ganhos do motorista fail-closed (onda 348B)", () => {
  beforeEach(() => {
    listMock.mockReset();
    totalMock.mockReset();
  });

  it("erro de leitura propaga nos dois wrappers, nunca []/0", async () => {
    listMock.mockRejectedValue(new Error("broker down"));
    totalMock.mockRejectedValue(new Error("broker down"));
    await expect(getDriverEarnings("driver-1")).rejects.toThrow("broker down");
    await expect(mobilityService.getDriverEarnings("driver-1", 30)).rejects.toThrow(
      "broker down",
    );
  });

  it("vazio provado continua [] e zero provado continua 0", async () => {
    listMock.mockResolvedValue([]);
    totalMock.mockResolvedValue(0);
    await expect(getDriverEarnings("driver-1")).resolves.toEqual([]);
    await expect(mobilityService.getDriverEarnings("driver-1", 30)).resolves.toBe(0);
  });

  it("valor provado passa intacto e a janela vira sinceIso provado", async () => {
    const rows = [{ created_at: "2026-12-10T10:00:00.000Z", actual_fare: 25 }];
    listMock.mockResolvedValue(rows);
    totalMock.mockResolvedValue(25);
    await expect(getDriverEarnings("driver-1")).resolves.toEqual(rows);
    await expect(mobilityService.getDriverEarnings("driver-1", 30)).resolves.toBe(25);
    const sinceIso = (totalMock.mock.calls[0][1] as { sinceIso: string }).sinceIso;
    expect(Number.isNaN(Date.parse(sinceIso))).toBe(false);
  });

  it("identidade em branco recusa antes do broker nos dois wrappers", async () => {
    await expect(getDriverEarnings("   ")).rejects.toThrow();
    await expect(mobilityService.getDriverEarnings("", 30)).rejects.toThrow();
    expect(listMock).not.toHaveBeenCalled();
    expect(totalMock).not.toHaveBeenCalled();
  });

  it("janela não provada (NaN/0/negativa) recusa antes do broker", async () => {
    for (const days of [Number.NaN, 0, -7, Number.POSITIVE_INFINITY]) {
      await expect(mobilityService.getDriverEarnings("driver-1", days)).rejects.toThrow();
    }
    expect(totalMock).not.toHaveBeenCalled();
  });
});
