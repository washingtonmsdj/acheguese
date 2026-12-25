import { beforeEach, describe, expect, it, vi } from "vitest";

const { getActiveProfile, pages, ranges } = vi.hoisted(() => ({
  getActiveProfile: vi.fn(),
  pages: [] as Array<{ data: unknown; error: unknown }>,
  ranges: [] as Array<[number, number]>,
}));

vi.mock("@/integrations/supabase", () => ({
  supabase: {
    from: () => {
      const chain: Record<string, unknown> = {};
      for (const method of ["select", "or", "in", "eq", "order"]) {
        chain[method] = () => chain;
      }
      chain.range = (from: number, to: number) => {
        ranges.push([from, to]);
        return Promise.resolve(pages.shift() ?? { data: [], error: null });
      };
      chain.then = (
        resolve: (value: unknown) => unknown,
        reject?: (reason: unknown) => unknown,
      ) =>
        Promise.resolve(pages.shift() ?? { data: [], error: null }).then(
          resolve,
          reject,
        );
      return chain;
    },
  },
}));
vi.mock("@/core/profiles/services/ProfileService", () => ({
  profileService: { getActiveProfile },
}));
vi.mock("../MobilityDispatchConfigService", () => ({
  MobilityDispatchConfigService: { getGlobalConfig: vi.fn() },
}));
vi.mock("../DriverRideHistoryReadService", () => ({
  DriverRideHistoryReadService: { list: vi.fn() },
}));
vi.mock("../MobilityServiceDriverQueries", () => ({
  getCompletedRidePaymentsByDriver: vi.fn(),
  getDriverCompleteProfile: vi.fn(),
  getDriverEarnings: vi.fn(),
  getDriverOfferCapabilities: vi.fn(),
  getDriverProfiles: vi.fn(),
  getMobilityStats: vi.fn(),
  getPassengerRating: vi.fn(),
  getTopDrivers: vi.fn(),
}));
vi.mock("../mobility.ride-read-queries", () => ({
  getMobilityConversations: vi.fn(),
  getOperationalVerificationEntries: vi.fn(),
  getRideAvailableSeats: vi.fn(),
  getRideBasicInfo: vi.fn(),
  getRideWithAddresses: vi.fn(),
}));

import {
  getUserDeliveries,
  getUserRideHistory,
  getUserRides,
} from "../mobility.queries";

function row(id: string) {
  return {
    id,
    passenger_profile_id: "profile-1",
    driver_profile_id: null,
    source_id: null,
    source_type: null,
    ride_mode: "ride",
    origin: "A",
    destination: "B",
    origin_lat: null,
    origin_lng: null,
    destination_lat: null,
    destination_lng: null,
    status: "completed",
    suggested_price: null,
    final_price: 25,
    driver_assigned_at: null,
    passenger_boarded_at: null,
    payment_method: null,
    departure_time: null,
    observation: null,
    driver_accepted_at: null,
    started_at: null,
    completed_at: null,
    passenger_confirmed_at: null,
    cancelled_at: null,
    cancellation_reason: null,
    created_at: "2026-12-01T10:00:00.000Z",
    updated_at: "2026-12-01T11:00:00.000Z",
  };
}
const pageOf = (n: number, start: number) => ({
  data: Array.from({ length: n }, (_, i) => row(`ride-${start + i}`)),
  error: null,
});

beforeEach(() => {
  vi.clearAllMocks();
  pages.length = 0;
  ranges.length = 0;
  getActiveProfile.mockResolvedValue({ id: "profile-1" });
});

describe("onda302b: listas do usuario paginam alem do teto de 1000", () => {
  it("getUserRideHistory busca todas as paginas (500+500+3)", async () => {
    pages.push(pageOf(500, 0), pageOf(500, 500), pageOf(3, 1000));
    const rides = await getUserRideHistory("user-1");
    expect(rides).toHaveLength(1003);
    expect(rides[1002].id).toBe("ride-1002");
    expect(ranges).toEqual([
      [0, 499],
      [500, 999],
      [1000, 1499],
    ]);
  });

  it("getUserRides e getUserDeliveries usam a mesma paginacao exaustiva", async () => {
    pages.push(pageOf(500, 0), pageOf(1, 500));
    await expect(getUserRides("user-1")).resolves.toHaveLength(501);
    pages.push(pageOf(500, 0), pageOf(2, 500));
    await expect(
      getUserDeliveries("user-1", "business" as never),
    ).resolves.toHaveLength(502);
  });

  it("erro em pagina posterior propaga (nunca lista parcial como total)", async () => {
    pages.push(pageOf(500, 0), {
      data: null,
      error: { message: "rls denied", code: "42501" },
    });
    await expect(getUserRideHistory("user-1")).rejects.toMatchObject({
      message: "rls denied",
    });
  });

  it("payload nulo sem erro lanca; vazio comprovado continua []", async () => {
    pages.push({ data: null, error: null });
    await expect(getUserRides("user-1")).rejects.toThrow(/payload nulo/);
    pages.push({ data: [], error: null });
    await expect(getUserRides("user-1")).resolves.toEqual([]);
    getActiveProfile.mockResolvedValue(null);
    await expect(getUserRideHistory("user-1")).resolves.toEqual([]);
  });
});
