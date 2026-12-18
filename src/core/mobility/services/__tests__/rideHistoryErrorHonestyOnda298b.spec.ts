import { beforeEach, describe, expect, it, vi } from "vitest";

const { getActiveProfile, queryResult } = vi.hoisted(() => ({
  getActiveProfile: vi.fn(),
  queryResult: vi.fn(),
}));

vi.mock("@/integrations/supabase", () => ({
  supabase: {
    from: () => {
      const chain: Record<string, unknown> = {};
      for (const method of ["select", "or", "in", "order", "eq", "range"]) {
        chain[method] = () => chain;
      }
      chain.then = (
        resolve: (value: unknown) => unknown,
        reject?: (reason: unknown) => unknown,
      ) => Promise.resolve(queryResult()).then(resolve, reject);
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

import { getUserRideHistory } from "../mobility.queries";

describe("onda298b: historico do passageiro, erro nao e vazio", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    getActiveProfile.mockResolvedValue({ id: "profile-1" });
  });

  it("erro da consulta propaga (nunca [])", async () => {
    queryResult.mockReturnValue({
      data: null,
      error: { message: "rls denied", code: "42501" },
    });
    await expect(getUserRideHistory("user-1")).rejects.toMatchObject({
      message: "rls denied",
    });
  });

  it("payload nulo sem erro lanca (nunca [])", async () => {
    queryResult.mockReturnValue({ data: null, error: null });
    await expect(getUserRideHistory("user-1")).rejects.toThrow(/payload nulo/);
  });

  it("falha ao resolver o perfil propaga sem consultar corridas", async () => {
    getActiveProfile.mockRejectedValue(new Error("profile rpc down"));
    await expect(getUserRideHistory("user-1")).rejects.toThrow(
      "profile rpc down",
    );
    expect(queryResult).not.toHaveBeenCalled();
  });

  it("ausencia comprovada continua [] (sem perfil / sem linhas)", async () => {
    getActiveProfile.mockResolvedValue(null);
    await expect(getUserRideHistory("user-1")).resolves.toEqual([]);

    getActiveProfile.mockResolvedValue({ id: "profile-1" });
    queryResult.mockReturnValue({ data: [], error: null });
    await expect(getUserRideHistory("user-1")).resolves.toEqual([]);
  });

  it("linhas reais sao mapeadas pelo read model", async () => {
    queryResult.mockReturnValue({
      data: [
        {
          id: "ride-1",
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
        },
      ],
      error: null,
    });
    const rides = await getUserRideHistory("user-1");
    expect(rides).toHaveLength(1);
    expect(rides[0].id).toBe("ride-1");
    expect(rides[0].status).toBe("completed");
  });
});
