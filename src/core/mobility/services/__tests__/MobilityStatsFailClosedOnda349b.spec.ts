import { beforeEach, describe, expect, it, vi } from "vitest";

const fromMock = vi.fn();

vi.mock("@/integrations/supabase", () => ({
  supabase: { from: (...args: unknown[]) => fromMock(...args) },
}));
vi.mock("@/core/profiles/services/ProfileService", () => ({ profileService: {} }));
vi.mock("@/shared/utils/logger", () => ({
  logger: { error: vi.fn(), warn: vi.fn(), info: vi.fn(), debug: vi.fn() },
}));
vi.mock("../DriverEarningsReadService", () => ({ DriverEarningsReadService: {} }));
vi.mock("../RideRatingService", () => ({ RideRatingService: {} }));
vi.mock("../../utils/driverRegistration", () => ({
  resolveDriverLicenseExpiryState: vi.fn(),
}));
vi.mock("../driverRating", () => ({ normalizeDriverRating: vi.fn() }));

import { getMobilityStats } from "../MobilityServiceDriverQueries";

type Payload = { data: null; error: { message: string } | null; count?: number | null };

function mockCounts(drivers: Payload, rides: Payload) {
  fromMock.mockImplementation((table: string) => ({
    select: () => Promise.resolve(table === "driver_data" ? drivers : rides),
  }));
}

describe("getMobilityStats fail-closed (onda 349B)", () => {
  beforeEach(() => fromMock.mockReset());

  it("returns proven counts, including proven zero", async () => {
    mockCounts({ data: null, error: null, count: 0 }, { data: null, error: null, count: 42 });
    await expect(getMobilityStats()).resolves.toEqual({ total_drivers: 0, total_rides: 42 });
  });

  it("propagates a drivers count error instead of inventing 0/0", async () => {
    mockCounts(
      { data: null, error: { message: "permission denied" }, count: null },
      { data: null, error: null, count: 7 },
    );
    await expect(getMobilityStats()).rejects.toThrow(/drivers count failed: permission denied/);
  });

  it("propagates a rides count error instead of inventing 0", async () => {
    mockCounts(
      { data: null, error: null, count: 3 },
      { data: null, error: { message: "timeout" }, count: null },
    );
    await expect(getMobilityStats()).rejects.toThrow(/rides count failed: timeout/);
  });

  it.each([null, undefined, Number.NaN, -1, 2.5])(
    "rejects unproven count %s instead of presenting it as fact",
    async (count) => {
      mockCounts(
        { data: null, error: null, count: count as number | null },
        { data: null, error: null, count: 1 },
      );
      await expect(getMobilityStats()).rejects.toThrow(/drivers count not proven/);
    },
  );

  it("propagates a rejected query", async () => {
    fromMock.mockImplementation(() => ({
      select: () => Promise.reject(new Error("network down")),
    }));
    await expect(getMobilityStats()).rejects.toThrow("network down");
  });
});
