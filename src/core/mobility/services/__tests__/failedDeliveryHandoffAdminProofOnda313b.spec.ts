import { beforeEach, describe, expect, it, vi } from "vitest";

const findAvailable = vi.fn();
const updateResolution = vi.fn();

vi.mock("../MobilityRpcService", () => ({
  MobilityRpcService: {
    findAvailableDriversForRide: (...args: unknown[]) => findAvailable(...args),
    updateFailedDeliveryResolution: (...args: unknown[]) =>
      updateResolution(...args),
  },
}));

import { FailedDeliveryHandoffAdminService } from "../FailedDeliveryHandoffAdminService";

describe("handoff admin fail-closed (onda313b mobilidade2)", () => {
  beforeEach(() => vi.clearAllMocks());

  it("request: sucesso só com updated=true da MESMA corrida", async () => {
    updateResolution.mockResolvedValue({
      updated: true,
      ride_id: "outra-corrida",
      resolution_status: "in_progress",
    });
    await expect(
      FailedDeliveryHandoffAdminService.request("ride-1", "driver-2", "motivo"),
    ).rejects.toThrow(/nao confirmou|não confirmou/i);
  });

  it("request: status de resolução divergente não é sucesso", async () => {
    updateResolution.mockResolvedValue({
      updated: true,
      ride_id: "ride-1",
      resolution_status: "resolved",
    });
    await expect(
      FailedDeliveryHandoffAdminService.request("ride-1", "driver-2", "motivo"),
    ).rejects.toThrow();
  });

  it("request: payload nulo/sem ride_id não é sucesso", async () => {
    updateResolution.mockResolvedValue(null);
    await expect(
      FailedDeliveryHandoffAdminService.request("ride-1", "driver-2", "motivo"),
    ).rejects.toThrow();
    updateResolution.mockResolvedValue({ updated: true });
    await expect(
      FailedDeliveryHandoffAdminService.request("ride-1", "driver-2", "motivo"),
    ).rejects.toThrow();
  });

  it("request: rideId vazio não chama o broker; espaços são normalizados", async () => {
    await expect(
      FailedDeliveryHandoffAdminService.request("   ", "driver-2", "motivo"),
    ).rejects.toThrow();
    expect(updateResolution).not.toHaveBeenCalled();

    updateResolution.mockResolvedValue({
      updated: true,
      ride_id: "ride-1",
      resolution_status: "in_progress",
    });
    await expect(
      FailedDeliveryHandoffAdminService.request(" ride-1 ", " driver-2 ", " motivo "),
    ).resolves.toEqual({
      updated: true,
      rideId: "ride-1",
      targetDriverProfileId: "driver-2",
    });
    expect(updateResolution).toHaveBeenCalledWith(
      expect.objectContaining({ rideId: "ride-1" }),
    );
  });

  it("listCandidates: payload sem lista é erro, não 'nenhum candidato'", async () => {
    findAvailable.mockResolvedValue(null);
    await expect(
      FailedDeliveryHandoffAdminService.listCandidates("ride-1"),
    ).rejects.toThrow();
    findAvailable.mockResolvedValue({ drivers: null });
    await expect(
      FailedDeliveryHandoffAdminService.listCandidates("ride-1"),
    ).rejects.toThrow();
  });

  it("listCandidates: vazio provado continua vazio; rideId/limit inválidos não chamam broker", async () => {
    findAvailable.mockResolvedValue({ drivers: [] });
    await expect(
      FailedDeliveryHandoffAdminService.listCandidates(" ride-1 "),
    ).resolves.toEqual([]);
    expect(findAvailable).toHaveBeenCalledWith(
      expect.objectContaining({ rideId: "ride-1", limit: 25 }),
    );

    findAvailable.mockClear();
    await expect(
      FailedDeliveryHandoffAdminService.listCandidates("  "),
    ).rejects.toThrow();
    await expect(
      FailedDeliveryHandoffAdminService.listCandidates("ride-1", Number.NaN),
    ).rejects.toThrow();
    expect(findAvailable).not.toHaveBeenCalled();
  });
});
