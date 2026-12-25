import { beforeEach, describe, expect, it, vi } from "vitest";
import { supabase } from "@/integrations/supabase";
import { profileService } from "@/core/profiles/services/ProfileService";
import { DriverEarningsReadService } from "../DriverEarningsReadService";
import { mobilityService } from "../MobilityRuntimeService";

// Onda291b: MobilityRuntimeService engolia falha de leitura e devolvia
// ausencia/zero/false fabricados:
// - getDriverData: erro -> null, e o useDriverProfileIdentity com
//   bootstrap admin criava perfil operacional a partir de leitura que
//   nunca provou ausencia;
// - getDriverStatsDetailed: erro -> null ("estatisticas nao disponiveis"
//   e, no DriverSuspensionAlert, suspensao sumia da tela);
// - getDriverVerificationStatus: erro -> {false,false,false};
// - getDriverEarnings: erro -> 0 ("ganhou R$ 0 em 30 dias");
// - checkSuspensionExpiry: erro engolido afirmava reconciliacao.
// Erro != ausencia/zero: a falha propaga; null/0 so nascem de leitura
// provada. Modulo pausado, sem flip: so cliente fail-closed/erro honesto.

vi.mock("@/integrations/supabase", () => ({
  supabase: { from: vi.fn(), rpc: vi.fn() },
}));

vi.mock("@/core/profiles/services/ProfileService", () => ({
  profileService: {
    getProfileById: vi.fn(),
    getProfileByType: vi.fn(),
    clearExpiredSuspension: vi.fn(),
  },
}));

vi.mock("../MobilityRpcService", () => ({
  MobilityRpcService: { updateDriverAvailability: vi.fn() },
}));

vi.mock("../DriverEarningsReadService", () => ({
  DriverEarningsReadService: { total: vi.fn() },
}));

const mockedFrom = vi.mocked(supabase.from);
const mockedById = vi.mocked(profileService.getProfileById);
const mockedByType = vi.mocked(profileService.getProfileByType);
const mockedClear = vi.mocked(profileService.clearExpiredSuspension);
const mockedTotal = vi.mocked(DriverEarningsReadService.total);

type Result = { data: unknown; error: unknown };

function mockTables(results: Record<string, Result>) {
  mockedFrom.mockImplementation(((table: string) => {
    const builder = {
      select: vi.fn(() => builder),
      eq: vi.fn(() => builder),
      maybeSingle: vi.fn(() =>
        Promise.resolve(results[table] ?? { data: null, error: null }),
      ),
    };
    return builder;
  }) as never);
}

describe("MobilityRuntimeService erro != ausencia/zero (onda291b)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("getDriverData: falha ao resolver perfil propaga, nunca vira null (sem bootstrap por erro)", async () => {
    const failure = new Error("network down");
    mockedById.mockRejectedValue(failure);

    await expect(mobilityService.getDriverData("user-1")).rejects.toBe(failure);
    expect(mockedByType).not.toHaveBeenCalled();
  });

  it("getDriverData: falha na leitura de driver_data propaga", async () => {
    const failure = new Error("permission denied for table driver_data");
    mockedById.mockResolvedValue({ id: "driver-1", profile_type: "driver" } as never);
    mockTables({ driver_data: { data: null, error: failure } });

    await expect(mobilityService.getDriverData("driver-1")).rejects.toBe(failure);
  });

  it("getDriverData: ausencia provada continua null", async () => {
    mockedById.mockResolvedValue(null as never);
    mockedByType.mockResolvedValue(null as never);

    await expect(mobilityService.getDriverData("user-1")).resolves.toBeNull();
  });

  it("getDriverStatsDetailed: erro propaga, ausencia provada continua null", async () => {
    const failure = new Error("permission denied");
    mockTables({
      driver_data: { data: null, error: failure },
      driver_availability: { data: null, error: null },
    });
    await expect(mobilityService.getDriverStatsDetailed("driver-1")).rejects.toBe(failure);

    mockTables({
      driver_data: { data: null, error: null },
      driver_availability: { data: null, error: null },
    });
    await expect(mobilityService.getDriverStatsDetailed("driver-1")).resolves.toBeNull();
  });

  it("getDriverVerificationStatus: erro propaga, nunca {false,false,false} fabricado", async () => {
    const failure = new Error("permission denied");
    mockTables({
      driver_data: { data: null, error: failure },
      driver_availability: { data: null, error: null },
    });

    await expect(mobilityService.getDriverVerificationStatus("driver-1")).rejects.toBe(
      failure,
    );
  });

  it("getDriverEarnings: erro propaga, nunca R$ 0 fabricado; total provado passa", async () => {
    const failure = new Error("broker unavailable");
    mockedTotal.mockRejectedValue(failure);
    await expect(mobilityService.getDriverEarnings("driver-1", 30)).rejects.toBe(failure);

    mockedTotal.mockResolvedValue(123.45);
    await expect(mobilityService.getDriverEarnings("driver-1", 30)).resolves.toBe(123.45);
  });

  it("checkSuspensionExpiry: falha de leitura propaga para o catch do chamador", async () => {
    const failure = new Error("network down");
    mockedById.mockRejectedValue(failure);

    await expect(mobilityService.checkSuspensionExpiry("driver-1")).rejects.toBe(failure);
    expect(mockedClear).not.toHaveBeenCalled();
  });
});
