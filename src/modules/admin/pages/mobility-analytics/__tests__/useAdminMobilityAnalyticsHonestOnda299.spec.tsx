import { act, renderHook, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const listWindowRides = vi.fn();
const listMetricRows = vi.fn();
const listDirectory = vi.fn();
const getAllRideRatings = vi.fn();

vi.mock("@/core/admin/services/AdminMobilityAnalyticsReadService", () => ({
  AdminMobilityAnalyticsReadService: {
    listWindowRides: (...args: unknown[]) => listWindowRides(...args),
  },
}));
vi.mock("@/core/admin/services/AdminMobilityAnalyticsDriverReadService", () => ({
  AdminMobilityAnalyticsDriverReadService: {
    listMetricRows: (...args: unknown[]) => listMetricRows(...args),
    listDirectory: (...args: unknown[]) => listDirectory(...args),
  },
}));
vi.mock("@/core/admin", () => ({
  adminMobilityService: {
    getAllRideRatings: (...args: unknown[]) => getAllRideRatings(...args),
  },
}));

import { useAdminMobilityAnalytics } from "../useAdminMobilityAnalytics";

describe("useAdminMobilityAnalytics honesto (onda 299A)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    listWindowRides.mockResolvedValue([]);
    listMetricRows.mockResolvedValue([]);
    listDirectory.mockResolvedValue([]);
    getAllRideRatings.mockResolvedValue([]);
  });

  it("erro de leitura expõe error e stats null (nunca tela em branco/zero)", async () => {
    listWindowRides.mockRejectedValue(new Error("broker down"));
    const { result } = renderHook(() => useAdminMobilityAnalytics(30, true));
    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(result.current.error?.message).toBe("broker down");
    expect(result.current.stats).toBeNull();
  });

  it("refetch após erro carrega dados reais e limpa o erro", async () => {
    listWindowRides.mockRejectedValueOnce(new Error("broker down"));
    const { result } = renderHook(() => useAdminMobilityAnalytics(30, true));
    await waitFor(() => expect(result.current.error).not.toBeNull());
    act(() => result.current.refetch());
    await waitFor(() => expect(result.current.stats).not.toBeNull());
    expect(result.current.error).toBeNull();
  });

  it("sem denominador as taxas são null, nunca 0% inventado", async () => {
    const { result } = renderHook(() => useAdminMobilityAnalytics(30, true));
    await waitFor(() => expect(result.current.stats).not.toBeNull());
    expect(result.current.stats?.avgRating).toBeNull();
    expect(result.current.stats?.verificationRate).toBeNull();
    expect(result.current.stats?.completionRate).toBeNull();
    expect(result.current.stats?.cancellationRate).toBeNull();
    expect(result.current.stats?.totalRides).toBe(0);
  });

  it("com denominador as taxas reais são calculadas", async () => {
    const now = new Date().toISOString();
    listWindowRides.mockResolvedValue([
      {
        created_at: now,
        updated_at: now,
        completed_at: now,
        status: "completed",
        final_price: 20,
        driver_profile_id: "d1",
      },
      {
        created_at: now,
        updated_at: now,
        cancelled_at: now,
        status: "cancelled",
        driver_profile_id: null,
      },
    ]);
    listMetricRows.mockResolvedValue([
      { id: "d1", is_verified: true },
      { id: "d2", is_verified: false },
    ]);
    getAllRideRatings.mockResolvedValue([{ rating: 5 }, { rating: 4 }]);
    const { result } = renderHook(() => useAdminMobilityAnalytics(30, true));
    await waitFor(() => expect(result.current.stats).not.toBeNull());
    expect(result.current.stats?.completionRate).toBe(50);
    expect(result.current.stats?.cancellationRate).toBe(50);
    expect(result.current.stats?.verificationRate).toBe(50);
    expect(result.current.stats?.avgRating).toBe(4.5);
  });

  it("falha ao trocar de período mantém stats anteriores com error (desatualizado ≠ atual)", async () => {
    const { result, rerender } = renderHook(
      ({ days }: { days: number }) => useAdminMobilityAnalytics(days, true),
      { initialProps: { days: 30 } },
    );
    await waitFor(() => expect(result.current.stats).not.toBeNull());
    listWindowRides.mockRejectedValue(new Error("broker down"));
    rerender({ days: 7 });
    await waitFor(() => expect(result.current.error).not.toBeNull());
    expect(result.current.stats).not.toBeNull();
    expect(result.current.loading).toBe(false);
  });
});
