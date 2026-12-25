import { beforeEach, describe, expect, it, vi } from "vitest";

const { pages, ranges, historyList } = vi.hoisted(() => ({
  pages: [] as Array<{ data: unknown; error: unknown }>,
  ranges: [] as Array<[number, number]>,
  historyList: vi.fn(),
}));

vi.mock("@/integrations/supabase", () => ({
  supabase: {
    from: () => {
      const chain: Record<string, unknown> = {};
      for (const method of ["select", "or", "in", "eq", "order", "limit"]) {
        chain[method] = () => chain;
      }
      chain.range = (from: number, to: number) => {
        ranges.push([from, to]);
        return Promise.resolve(pages.shift() ?? { data: [], error: null });
      };
      chain.maybeSingle = () =>
        Promise.resolve(pages.shift() ?? { data: null, error: null });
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
  profileService: { getActiveProfile: vi.fn() },
}));
vi.mock("../MobilityDispatchConfigService", () => ({
  MobilityDispatchConfigService: { getGlobalConfig: vi.fn() },
}));
vi.mock("../DriverRideHistoryReadService", () => ({
  DriverRideHistoryReadService: { list: historyList },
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
  getActiveRide,
  getRidesByDriverProfile,
  getRidesByPassenger,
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
  historyList.mockResolvedValue([]);
});

describe("onda303b: erro nao vira ausencia nas leituras restantes", () => {
  it("getActiveRide propaga erro em vez de afirmar sem corrida ativa", async () => {
    pages.push({ data: null, error: { message: "rls down" } });
    await expect(getActiveRide("profile-1")).rejects.toMatchObject({
      message: "rls down",
    });
  });

  it("getActiveRide: ausencia comprovada continua null e linha mapeia", async () => {
    pages.push({ data: null, error: null });
    await expect(getActiveRide("profile-1")).resolves.toBeNull();
    pages.push({ data: row("ride-9"), error: null });
    await expect(getActiveRide("profile-1")).resolves.toMatchObject({
      id: "ride-9",
    });
  });

  it("getRidesByPassenger pagina alem do teto e payload nulo lanca", async () => {
    pages.push(pageOf(500, 0), pageOf(500, 500), pageOf(3, 1000));
    const rides = await getRidesByPassenger("profile-1");
    expect(rides).toHaveLength(1003);
    expect(rides[1002].id).toBe("ride-1002");
    expect(ranges).toEqual([
      [0, 499],
      [500, 999],
      [1000, 1499],
    ]);

    pages.push({ data: null, error: null });
    await expect(getRidesByPassenger("profile-1")).rejects.toThrow();
  });

  it("getRidesByPassenger: erro na 2a pagina propaga, vazio comprovado e []", async () => {
    pages.push(pageOf(500, 0), { data: null, error: { message: "boom" } });
    await expect(getRidesByPassenger("profile-1")).rejects.toMatchObject({
      message: "boom",
    });
    pages.push({ data: [], error: null });
    await expect(getRidesByPassenger("profile-1")).resolves.toEqual([]);
  });

  it("getRidesByDriverProfile pagina as ativas e payload nulo lanca", async () => {
    pages.push(pageOf(500, 0), pageOf(2, 500));
    const rides = await getRidesByDriverProfile("driver-1");
    expect(rides).toHaveLength(502);

    pages.push({ data: null, error: null });
    await expect(getRidesByDriverProfile("driver-1")).rejects.toThrow();
  });
});
