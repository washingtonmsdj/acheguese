import { act, renderHook } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const getDriverProfiles = vi.fn();
const getModerationRows = vi.fn();

vi.mock("@/shared/hooks/use-toast", () => ({
  useToast: () => ({ toast: vi.fn() }),
}));
vi.mock("@/shared/utils/logger", () => ({
  logger: { error: vi.fn(), warn: vi.fn(), info: vi.fn() },
}));
vi.mock("@/core/admin/services/AdminUserService", () => ({
  AdminUserService: { suspendProfile: vi.fn(), unsuspendProfile: vi.fn() },
}));
vi.mock("@/core/admin/services/AdminMobilityRuntimeService", () => ({
  adminMobilityRuntimeService: {
    createDriverModerationEvent: vi.fn(),
    getDriverProfiles: (...args: unknown[]) => getDriverProfiles(...args),
    listDriverModerationEvents: vi.fn(async () => []),
  },
}));
vi.mock("@/core/admin/services/AdminDriverModerationService", () => ({
  AdminDriverModerationService: {
    getModerationRows: (...args: unknown[]) => getModerationRows(...args),
    resolveVerificationStatus: () => "pending",
    getFallbackSuspensionHistory: vi.fn(async () => []),
  },
}));

import { useDriverManagement } from "./useDriverManagement";

const row = (id: string) => ({
  profile_id: id,
  name: `Motorista ${id}`,
  created_at: "2026-12-18T00:00:00.000Z",
  is_verified: false,
  is_online: false,
  rating: 0,
  total_rides: 0,
});
const moderationFor = (ids: string[]) =>
  new Map(ids.map((id) => [id, { id, is_suspended: false }]));

beforeEach(() => {
  vi.clearAllMocks();
  getModerationRows.mockImplementation(async (ids: string[]) =>
    moderationFor(ids),
  );
});

describe("useDriverManagement onda338 carga honesta", () => {
  it("erro na recarga preserva a lista conhecida e expoe loadError; retry limpa", async () => {
    const { result } = renderHook(() => useDriverManagement(false, false));
    getDriverProfiles.mockResolvedValueOnce({ data: [row("d1")], error: null });
    await act(async () => {
      await result.current.loadDrivers();
    });
    expect(result.current.drivers.map((d) => d.profile_id)).toEqual(["d1"]);
    expect(result.current.loadError).toBeNull();

    getDriverProfiles.mockResolvedValueOnce({
      data: [],
      error: new Error("rede caiu"),
    });
    await act(async () => {
      await result.current.loadDrivers();
    });
    // Erro pos-ack nao apaga a fila nem inventa total zero.
    expect(result.current.drivers.map((d) => d.profile_id)).toEqual(["d1"]);
    expect(result.current.loadError).toBeTruthy();

    getDriverProfiles.mockResolvedValueOnce({ data: [], error: null });
    await act(async () => {
      await result.current.loadDrivers();
    });
    expect(result.current.drivers).toEqual([]);
    expect(result.current.loadError).toBeNull();
  });

  it("erro inicial, payload nulo, linha invalida e duplicado sao erro, nao fila vazia", async () => {
    const { result } = renderHook(() => useDriverManagement(false, false));

    getDriverProfiles.mockRejectedValueOnce(new Error("boom"));
    await act(async () => {
      await result.current.loadDrivers();
    });
    expect(result.current.drivers).toEqual([]);
    expect(result.current.loadError).toBeTruthy();

    getDriverProfiles.mockResolvedValueOnce({ data: null, error: null });
    await act(async () => {
      await result.current.loadDrivers();
    });
    expect(result.current.loadError).toBeTruthy();

    getDriverProfiles.mockResolvedValueOnce({ data: [row("d1")], error: null });
    await act(async () => {
      await result.current.loadDrivers();
    });
    expect(result.current.loadError).toBeNull();

    getDriverProfiles.mockResolvedValueOnce({
      data: [row("d2"), { profile_id: "d3" }],
      error: null,
    });
    await act(async () => {
      await result.current.loadDrivers();
    });
    expect(result.current.drivers.map((d) => d.profile_id)).toEqual(["d1"]);
    expect(result.current.loadError).toBeTruthy();

    getDriverProfiles.mockResolvedValueOnce({
      data: [row("d2"), row("d2")],
      error: null,
    });
    await act(async () => {
      await result.current.loadDrivers();
    });
    expect(result.current.drivers.map((d) => d.profile_id)).toEqual(["d1"]);
    expect(result.current.loadError).toBeTruthy();
  });

  it("moderacao sem o alvo nao inventa status/suspensao: erro e lista preservada", async () => {
    const { result } = renderHook(() => useDriverManagement(false, false));
    getDriverProfiles.mockResolvedValue({ data: [row("d1")], error: null });
    await act(async () => {
      await result.current.loadDrivers();
    });
    expect(result.current.loadError).toBeNull();

    getModerationRows.mockResolvedValueOnce(new Map());
    await act(async () => {
      await result.current.loadDrivers();
    });
    expect(result.current.drivers.map((d) => d.profile_id)).toEqual(["d1"]);
    expect(result.current.loadError).toBeTruthy();
  });

  it("carga antiga que resolve depois nao sobrescreve a nova nem aplica erro tardio", async () => {
    const { result } = renderHook(() => useDriverManagement(false, false));
    let resolveOld!: (v: unknown) => void;
    let rejectStale!: (e: unknown) => void;
    getDriverProfiles
      .mockImplementationOnce(
        () => new Promise((resolve) => { resolveOld = resolve; }),
      )
      .mockResolvedValueOnce({ data: [row("novo")], error: null })
      .mockImplementationOnce(
        () => new Promise((_resolve, reject) => { rejectStale = reject; }),
      )
      .mockResolvedValueOnce({ data: [row("novo")], error: null });

    let oldLoad!: Promise<void>;
    act(() => {
      oldLoad = result.current.loadDrivers();
    });
    await act(async () => {
      await result.current.loadDrivers();
    });
    expect(result.current.drivers.map((d) => d.profile_id)).toEqual(["novo"]);

    await act(async () => {
      resolveOld({ data: [row("velho")], error: null });
      await oldLoad;
    });
    expect(result.current.drivers.map((d) => d.profile_id)).toEqual(["novo"]);
    expect(result.current.loadError).toBeNull();

    let staleLoad!: Promise<void>;
    act(() => {
      staleLoad = result.current.loadDrivers();
    });
    await act(async () => {
      await result.current.loadDrivers();
    });
    await act(async () => {
      rejectStale(new Error("erro tardio"));
      await staleLoad;
    });
    expect(result.current.drivers.map((d) => d.profile_id)).toEqual(["novo"]);
    expect(result.current.loadError).toBeNull();
    expect(result.current.loading).toBe(false);
  });
});
