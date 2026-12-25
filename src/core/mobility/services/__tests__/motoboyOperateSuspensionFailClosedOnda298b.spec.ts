import { beforeEach, describe, expect, it, vi } from "vitest";

const getDriverData = vi.fn();
const getProfileById = vi.fn();
const getStatus = vi.fn();

vi.mock("@/integrations/supabase", () => ({ supabase: { from: vi.fn(), auth: {} } }));
vi.mock("@/core/profiles/services/ProfileService", () => ({
  profileService: { getProfileById: (...args: unknown[]) => getProfileById(...args) },
}));
vi.mock(
  "@/core/profiles/services/multi-profile/profileMembersService",
  () => ({ ProfileMembersService: {} }),
);
vi.mock("@/shared/utils/logger", () => ({
  logger: { error: vi.fn(), info: vi.fn(), warn: vi.fn() },
}));
vi.mock("../MobilityRolloutService", () => ({ mobilityRolloutService: {} }));
vi.mock("../MobilityRuntimeService", () => ({
  mobilityService: { getDriverData: (...args: unknown[]) => getDriverData(...args) },
}));
vi.mock("../DriverAvailabilityService", () => ({
  DriverAvailabilityService: { getStatus: (...args: unknown[]) => getStatus(...args) },
}));
vi.mock("../RideOperationalContextReadService", () => ({
  RideOperationalContextReadService: {},
}));

import { MotoboyAuthorizationService } from "../MotoboyAuthorizationService";

const DRIVER = "driver-profile-1";

beforeEach(() => {
  vi.clearAllMocks();
  getDriverData.mockResolvedValue({ can_do_delivery: true });
  getProfileById.mockResolvedValue({ id: DRIVER, is_suspended: false });
  getStatus.mockResolvedValue({
    isOnline: true,
    activeRideId: undefined,
    activeRideMode: undefined,
  });
});

describe("canOperateDelivery: suspensao fail-closed (onda298b mobilidade1)", () => {
  it("erro ao ler o perfil nao autoriza (antes: catch->null = nao suspenso)", async () => {
    getProfileById.mockRejectedValue(new Error("read failed"));
    const result = await MotoboyAuthorizationService.canOperateDelivery(DRIVER);
    expect(result.allowed).toBe(false);
    expect(getStatus).not.toHaveBeenCalled();
  });

  it("perfil ausente bloqueia: sem perfil nao se prova nao-suspenso", async () => {
    getProfileById.mockResolvedValue(null);
    const result = await MotoboyAuthorizationService.canOperateDelivery(DRIVER);
    expect(result).toMatchObject({ allowed: false, code: "PROFILE_NOT_FOUND" });
  });

  it("motorista suspenso continua bloqueado", async () => {
    getProfileById.mockResolvedValue({ id: DRIVER, is_suspended: true });
    const result = await MotoboyAuthorizationService.canOperateDelivery(DRIVER);
    expect(result).toMatchObject({ allowed: false, code: "DRIVER_SUSPENDED" });
  });

  it("can_do_delivery truthy nao-booleano nao habilita", async () => {
    getDriverData.mockResolvedValue({ can_do_delivery: "false" });
    const result = await MotoboyAuthorizationService.canOperateDelivery(DRIVER);
    expect(result).toMatchObject({ allowed: false, code: "DRIVER_CANNOT_DELIVER" });
  });

  it("caminho feliz preservado: habilitado, nao suspenso, online", async () => {
    const result = await MotoboyAuthorizationService.canOperateDelivery(DRIVER);
    expect(result).toEqual({ allowed: true });
  });
});
