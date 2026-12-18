import { beforeEach, describe, expect, it, vi } from "vitest";
import { supabase } from "@/integrations/supabase";
import { RideOperationalContextReadService } from "../RideOperationalContextReadService";

vi.mock("@/integrations/supabase", () => ({
  supabase: { from: vi.fn() },
}));

const RIDE_ID = "ride-311b";
const validRow = {
  id: RIDE_ID,
  status: "driver_accepted",
  passenger_profile_id: "passenger-1",
  driver_profile_id: "driver-1",
  ride_mode: "passenger",
};

const mockedFrom = vi.mocked(supabase.from) as unknown as ReturnType<typeof vi.fn>;

function respondWith(payload: unknown) {
  const chain = {
    select: vi.fn(() => chain),
    eq: vi.fn(() => chain),
    maybeSingle: vi.fn(async () => payload),
  };
  mockedFrom.mockReturnValue(chain);
  return chain;
}

describe("RideOperationalContextReadService (onda 311B)", () => {
  beforeEach(() => mockedFrom.mockReset());

  it("devolve a linha provada da corrida pedida", async () => {
    respondWith({ data: validRow, error: null });
    await expect(
      RideOperationalContextReadService.getLifecycle(RIDE_ID),
    ).resolves.toEqual(validRow);
  });

  it("null provado continua 'nao encontrada'", async () => {
    respondWith({ data: null, error: null });
    await expect(
      RideOperationalContextReadService.getLifecycle(RIDE_ID),
    ).resolves.toBeNull();
  });

  it("payload ausente nao vira ausencia provada", async () => {
    respondWith({ data: undefined, error: null });
    await expect(
      RideOperationalContextReadService.getLifecycle(RIDE_ID),
    ).rejects.toThrow(/data/);
  });

  it("linha de outra corrida nao autoriza decisao nesta", async () => {
    respondWith({ data: { ...validRow, id: "outra-corrida" }, error: null });
    await expect(
      RideOperationalContextReadService.getLifecycle(RIDE_ID),
    ).rejects.toThrow(/id/);
  });

  it.each([
    ["status", { status: "" }],
    ["status", { status: 42 }],
    ["passenger_profile_id", { passenger_profile_id: null }],
    ["driver_profile_id", { driver_profile_id: 7 }],
    ["ride_mode", { ride_mode: false }],
  ])("campo %s fora do contrato lanca erro", async (field, patch) => {
    respondWith({ data: { ...validRow, ...patch }, error: null });
    await expect(
      RideOperationalContextReadService.getLifecycle(RIDE_ID),
    ).rejects.toThrow(new RegExp(field));
  });

  it("driver/ride_mode null provados sao aceitos", async () => {
    const row = { ...validRow, driver_profile_id: null, ride_mode: null };
    respondWith({ data: row, error: null });
    await expect(
      RideOperationalContextReadService.getLifecycle(RIDE_ID),
    ).resolves.toEqual(row);
  });

  it("rideId vazio lanca erro mesmo com null", async () => {
    respondWith({ data: null, error: null });
    await expect(
      RideOperationalContextReadService.getLifecycle("  "),
    ).rejects.toThrow(/rideId/);
  });

  it("getFailedDelivery exige metadata objeto ou null", async () => {
    respondWith({
      data: { ...validRow, failed_delivery_metadata: ["x"] },
      error: null,
    });
    await expect(
      RideOperationalContextReadService.getFailedDelivery(RIDE_ID),
    ).rejects.toThrow(/failed_delivery_metadata/);

    const row = { ...validRow, failed_delivery_metadata: { reason: "ausente" } };
    respondWith({ data: row, error: null });
    await expect(
      RideOperationalContextReadService.getFailedDelivery(RIDE_ID),
    ).resolves.toEqual(row);
  });

  it("erro explicito continua lancando", async () => {
    respondWith({ data: null, error: { message: "boom" } });
    await expect(
      RideOperationalContextReadService.getLifecycle(RIDE_ID),
    ).rejects.toMatchObject({ message: "boom" });
  });
});
