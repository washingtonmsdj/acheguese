import { act, renderHook } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { DriverRequest } from "../sections/types";

const createEvent = vi.fn();
const suspendProfile = vi.fn();
const unsuspendProfile = vi.fn();
const getDriverProfiles = vi.fn();

vi.mock("@/shared/hooks/use-toast", () => ({
  useToast: () => ({ toast: vi.fn() }),
}));
vi.mock("@/shared/utils/logger", () => ({
  logger: { error: vi.fn(), warn: vi.fn(), info: vi.fn() },
}));
vi.mock("@/core/admin/services/AdminUserService", () => ({
  AdminUserService: {
    suspendProfile: (...args: unknown[]) => suspendProfile(...args),
    unsuspendProfile: (...args: unknown[]) => unsuspendProfile(...args),
  },
}));
vi.mock("@/core/admin/services/AdminMobilityRuntimeService", () => ({
  adminMobilityRuntimeService: {
    createDriverModerationEvent: (...args: unknown[]) => createEvent(...args),
    getDriverProfiles: (...args: unknown[]) => getDriverProfiles(...args),
    listDriverModerationEvents: vi.fn(async () => []),
  },
}));
vi.mock("@/core/admin/services/AdminDriverModerationService", () => ({
  AdminDriverModerationService: {
    getModerationRows: vi.fn(async () => new Map()),
    resolveVerificationStatus: () => "pending",
    getFallbackSuspensionHistory: vi.fn(async () => []),
  },
}));

import { useDriverManagement } from "./useDriverManagement";

const driver = { profile_id: "driver-1", name: "Motorista Um" } as DriverRequest;

beforeEach(() => {
  vi.clearAllMocks();
  getDriverProfiles.mockResolvedValue({ data: [], error: null });
  createEvent.mockResolvedValue(undefined);
  suspendProfile.mockResolvedValue(undefined);
  unsuspendProfile.mockResolvedValue(undefined);
});

describe("useDriverManagement onda337 ack/voo", () => {
  it("rejeicao sem ack retorna false; com ack retorna true e motivo exato", async () => {
    const { result } = renderHook(() => useDriverManagement(false, false));
    createEvent.mockRejectedValueOnce(new Error("recusado"));
    let ok: boolean | undefined;
    await act(async () => {
      ok = await result.current.handleReject(driver, "  documento ilegivel  ");
    });
    expect(ok).toBe(false);

    await act(async () => {
      ok = await result.current.handleReject(driver, "  documento ilegivel  ");
    });
    expect(ok).toBe(true);
    expect(createEvent).toHaveBeenLastCalledWith(
      expect.objectContaining({
        driverProfileId: "driver-1",
        action: "rejected",
        reason: "documento ilegivel",
      }),
    );
  });

  it("motivo vazio e alvo vazio nao vao ao servico e retornam false", async () => {
    const { result } = renderHook(() => useDriverManagement(false, false));
    let okReject: boolean | undefined;
    let okApprove: boolean | undefined;
    await act(async () => {
      okReject = await result.current.handleReject(driver, "   ");
      okApprove = await result.current.handleApprove({
        ...driver,
        profile_id: " ",
      } as DriverRequest);
    });
    expect(okReject).toBe(false);
    expect(okApprove).toBe(false);
    expect(createEvent).not.toHaveBeenCalled();
  });

  it("segunda acao em voo e recusada sem duplo envio", async () => {
    const { result } = renderHook(() => useDriverManagement(false, false));
    let release!: () => void;
    createEvent.mockImplementationOnce(
      () => new Promise<void>((resolve) => { release = resolve; }),
    );
    let first!: Promise<boolean>;
    let second: boolean | undefined;
    act(() => {
      first = result.current.handleApprove(driver);
    });
    await act(async () => {
      second = await result.current.handleSuspend(driver, "motivo");
    });
    expect(second).toBe(false);
    expect(suspendProfile).not.toHaveBeenCalled();
    await act(async () => {
      release();
      await expect(first).resolves.toBe(true);
    });
    expect(createEvent).toHaveBeenCalledTimes(1);
  });

  it("suspensao parcial (evento falha apos suspender) retorna false", async () => {
    const { result } = renderHook(() => useDriverManagement(false, false));
    createEvent.mockRejectedValueOnce(new Error("evento recusado"));
    let ok: boolean | undefined;
    await act(async () => {
      ok = await result.current.handleSuspend(driver, "Suspenso pelo administrador");
    });
    expect(ok).toBe(false);
    expect(suspendProfile).toHaveBeenCalledWith(
      "driver-1",
      "Suspenso pelo administrador",
      expect.any(Date),
    );
  });
});
