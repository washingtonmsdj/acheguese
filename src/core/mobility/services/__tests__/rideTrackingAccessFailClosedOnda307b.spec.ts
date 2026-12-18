import { beforeEach, describe, expect, it, vi } from "vitest";
import { supabase } from "@/integrations/supabase";
import { RideTrackingAccessService } from "../RideTrackingAccessService";

vi.mock("@/integrations/supabase", () => ({
  supabase: { rpc: vi.fn() },
}));

const rpc = vi.mocked(
  supabase as unknown as { rpc: ReturnType<typeof vi.fn> },
).rpc;

const validLocation = {
  latitude: -12.97,
  longitude: -38.5,
  accuracy: 12,
  heading: 90,
  speed: 8,
  timestamp: "2026-12-18T07:00:00.000Z",
};

function payload(overrides: Record<string, unknown> = {}) {
  return {
    data: {
      tracking_allowed: true,
      driver_profile_id: "driver-1",
      ride_status: "in_delivery",
      location: validLocation,
      ...overrides,
    },
    error: null,
  };
}

describe("RideTrackingAccessService fail-closed (onda 307b)", () => {
  beforeEach(() => rpc.mockReset());

  it("caminho feliz: acesso permitido entrega posicao provada", async () => {
    rpc.mockResolvedValue(payload());
    const result =
      await RideTrackingAccessService.getDriverPositionForRide("ride-1");
    expect(result.success).toBe(true);
    expect(result.data?.trackingAllowed).toBe(true);
    expect(result.data?.driverProfileId).toBe("driver-1");
    expect(result.data?.position).toEqual(validLocation);
  });

  it("acesso negado nao carrega posicao nem identidade, mesmo com payload inconsistente", async () => {
    rpc.mockResolvedValue(payload({ tracking_allowed: false }));
    const result =
      await RideTrackingAccessService.getDriverPositionForRide("ride-1");
    expect(result.success).toBe(true);
    expect(result.data?.trackingAllowed).toBe(false);
    expect(result.data?.position).toBeNull();
    expect(result.data?.driverProfileId).toBeNull();
  });

  it("accuracy ausente nao vira precisao perfeita (0 inventado)", async () => {
    rpc.mockResolvedValue(
      payload({ location: { ...validLocation, accuracy: undefined } }),
    );
    const result =
      await RideTrackingAccessService.getDriverPositionForRide("ride-1");
    expect(result.data?.position).toBeNull();
  });

  it("accuracy negativa e timestamp ilegivel recusam a posicao", async () => {
    rpc.mockResolvedValue(
      payload({ location: { ...validLocation, accuracy: -1 } }),
    );
    expect(
      (await RideTrackingAccessService.getDriverPositionForRide("ride-1"))
        .data?.position,
    ).toBeNull();

    rpc.mockResolvedValue(
      payload({ location: { ...validLocation, timestamp: "agora" } }),
    );
    expect(
      (await RideTrackingAccessService.getDriverPositionForRide("ride-1"))
        .data?.position,
    ).toBeNull();
  });

  it("heading/speed sujos sao descartados sem derrubar a posicao provada", async () => {
    rpc.mockResolvedValue(
      payload({ location: { ...validLocation, heading: 720, speed: -3 } }),
    );
    const result =
      await RideTrackingAccessService.getDriverPositionForRide("ride-1");
    expect(result.data?.position?.latitude).toBe(validLocation.latitude);
    expect(result.data?.position?.heading).toBeUndefined();
    expect(result.data?.position?.speed).toBeUndefined();
  });

  it("driver_profile_id vazio vira null e ride_status vazio vira unknown", async () => {
    rpc.mockResolvedValue(
      payload({ driver_profile_id: "  ", ride_status: "" }),
    );
    const result =
      await RideTrackingAccessService.getDriverPositionForRide("ride-1");
    expect(result.data?.driverProfileId).toBeNull();
    expect(result.data?.rideStatus).toBe("unknown");
  });
});
