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
import { calculateDriverStats } from "../utils/statsCalculator";

const row = (id: string, extra: Record<string, unknown> = {}) => ({
  profile_id: id,
  name: `Motorista ${id}`,
  created_at: "2026-12-18T00:00:00.000Z",
  ...extra,
});

beforeEach(() => {
  vi.clearAllMocks();
  getModerationRows.mockImplementation(async (ids: string[]) =>
    new Map(ids.map((id) => [id, { id, is_suspended: false }])),
  );
});

async function load(rows: unknown[]) {
  const { result } = renderHook(() => useDriverManagement(false, false));
  getDriverProfiles.mockResolvedValueOnce({ data: rows, error: null });
  await act(async () => {
    await result.current.loadDrivers();
  });
  return result.current.drivers;
}

describe("useDriverManagement onda341 rating/total_rides honestos", () => {
  it("nulo/ausente vira desconhecido (null), nao zero inventado", async () => {
    const drivers = await load([
      row("d1", { rating: null, total_rides: null }),
      row("d2"),
    ]);
    expect(drivers.map((d) => [d.rating, d.total_rides])).toEqual([
      [null, null],
      [null, null],
    ]);
  });

  it("nota so provada em (0,5]; fora disso e desconhecida", async () => {
    const drivers = await load([
      row("d1", { rating: 4.8 }),
      row("d2", { rating: 5 }),
      row("d3", { rating: 0 }),
      row("d4", { rating: 5.1 }),
      row("d5", { rating: -1 }),
      row("d6", { rating: Number.NaN }),
      row("d7", { rating: "4.5" }),
    ]);
    expect(drivers.map((d) => d.rating)).toEqual([
      4.8, 5, null, null, null, null, null,
    ]);
  });

  it("contagem so inteira >= 0 provada; zero provado continua zero", async () => {
    const drivers = await load([
      row("d1", { total_rides: 0 }),
      row("d2", { total_rides: 12 }),
      row("d3", { total_rides: -1 }),
      row("d4", { total_rides: 2.5 }),
      row("d5", { total_rides: Number.POSITIVE_INFINITY }),
      row("d6", { total_rides: "7" }),
    ]);
    expect(drivers.map((d) => d.total_rides)).toEqual([
      0, 12, null, null, null, null,
    ]);
  });

  it("soma de corridas com desconhecido e desconhecida, nao subtotal", async () => {
    const drivers = await load([
      row("d1", { total_rides: 3 }),
      row("d2", { total_rides: null }),
    ]);
    expect(calculateDriverStats(drivers).totalRides).toBeNull();

    const known = await load([
      row("d1", { total_rides: 3 }),
      row("d2", { total_rides: 0 }),
    ]);
    expect(calculateDriverStats(known).totalRides).toBe(3);
    expect(calculateDriverStats([]).totalRides).toBe(0);
  });
});
