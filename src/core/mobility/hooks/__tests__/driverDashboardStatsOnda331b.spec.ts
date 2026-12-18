import { describe, expect, it } from "vitest";
import { resolveDriverDashboardStats } from "../driverDashboardStats";

const counts = { completedCount: 3, payableCompletedCount: 2, cancelledCount: 1 };

describe("resolveDriverDashboardStats (onda331b mobilidade2)", () => {
  it("rating/aceitacao desconhecidos nao viram 5.0/100% inventados", () => {
    const stats = resolveDriverDashboardStats(
      { rating: null, acceptance_rate: null },
      counts,
    );
    expect(stats.avgRating).toBeNull();
    expect(stats.acceptanceRate).toBeNull();
    expect(stats.onlineHoursToday).toBeNull();
  });

  it("sem driverData tambem nao inventa reputacao", () => {
    const stats = resolveDriverDashboardStats(null, counts);
    expect(stats.avgRating).toBeNull();
    expect(stats.acceptanceRate).toBeNull();
  });

  it("valores fora do contrato viram desconhecido, nao fato", () => {
    for (const rating of [Number.NaN, Number.POSITIVE_INFINITY, -1, 5.1, "5"]) {
      expect(
        resolveDriverDashboardStats({ rating }, counts).avgRating,
      ).toBeNull();
    }
    for (const acceptance_rate of [Number.NaN, -1, 101, "100"]) {
      expect(
        resolveDriverDashboardStats({ acceptance_rate }, counts)
          .acceptanceRate,
      ).toBeNull();
    }
  });

  it("valores provados sao preservados, inclusive zero provado", () => {
    const stats = resolveDriverDashboardStats(
      {
        rating: 0,
        acceptance_rate: 0,
        total_rides: 10,
        total_rides_completed: 8,
        total_rides_cancelled: 1,
      },
      counts,
    );
    expect(stats.avgRating).toBe(0);
    expect(stats.acceptanceRate).toBe(0);
    expect(stats.totalRides).toBe(10);
    expect(stats.completedRides).toBe(8);
    expect(stats.cancelledRides).toBe(1);
  });

  it("contadores ausentes seguem derivados da lista de corridas", () => {
    const stats = resolveDriverDashboardStats(
      { rating: 4.5, acceptance_rate: 90 },
      counts,
    );
    expect(stats.avgRating).toBe(4.5);
    expect(stats.acceptanceRate).toBe(90);
    expect(stats.totalRides).toBe(3);
    expect(stats.completedRides).toBe(2);
    expect(stats.cancelledRides).toBe(1);
  });
});
