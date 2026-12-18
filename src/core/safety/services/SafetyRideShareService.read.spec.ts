import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ rpc: vi.fn() }));

vi.mock("@/integrations/supabase", () => ({
  supabase: { rpc: mocks.rpc },
}));

import { SafetyRideShareService } from "./SafetyRideShareService";

const service = new SafetyRideShareService({
  getShareExpirationHours: () => 24,
});

describe("getSharedRideData — error is not an invalid link", () => {
  beforeEach(() => vi.clearAllMocks());

  it("RPC/transport failure throws instead of returning null", async () => {
    mocks.rpc.mockResolvedValue({
      data: null,
      error: { message: "connection failed" },
    });
    await expect(service.getSharedRideData("tok")).rejects.toMatchObject({
      message: "connection failed",
    });
  });

  it("answer with no row is null (unknown/expired/revoked token)", async () => {
    mocks.rpc.mockResolvedValue({ data: [], error: null });
    await expect(service.getSharedRideData("tok")).resolves.toBeNull();
  });

  it("non-finite coordinates are not exposed as a location", async () => {
    mocks.rpc.mockResolvedValue({
      data: [
        {
          ride_id: "ride-1",
          ride_status: "in_progress",
          origin: "A",
          destination: "B",
          driver_name: "Motorista",
          vehicle_model: null,
          vehicle_plate: null,
          current_lat: Number.NaN,
          current_lng: -38.5,
          location_updated_at: new Date().toISOString(),
        },
      ],
      error: null,
    });
    const data = await service.getSharedRideData("tok");
    expect(data?.currentLocation).toBeUndefined();
  });
});
