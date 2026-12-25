import { beforeEach, describe, expect, it, vi } from "vitest";

const ssot = vi.hoisted(() => ({
  geocode: vi.fn(),
  reverseGeocode: vi.fn(),
  extractLocationInfo: vi.fn(() => ({
    neighborhood: "Pituba",
    city: "Salvador",
    state: "BA",
    locationId: "loc-1",
    locationType: "neighborhood",
    territoryStatus: "matched" as const,
  })),
}));

vi.mock("@/core/location/services/LocationGeocodingService", () => ({
  locationGeocodingService: ssot,
}));

import { GeocodingService } from "./MapGeocodingAdapter";

const validResult = {
  coordinates: { latitude: -12.99, longitude: -38.45 },
  displayAddress: "Rua X, 10 - Pituba, Salvador - BA",
  providerAddress: { street: "Rua X", number: "10" },
  systemAddress: { postalCode: "41830-000", country: "BR" },
};

describe("MapGeocodingAdapter — erro ≠ vazio (onda 300B)", () => {
  const service = new GeocodingService();

  beforeEach(() => {
    vi.clearAllMocks();
    ssot.extractLocationInfo.mockReturnValue({
      neighborhood: "Pituba",
      city: "Salvador",
      state: "BA",
      locationId: "loc-1",
      locationType: "neighborhood",
      territoryStatus: "matched" as const,
    });
  });

  it("geocode propaga erro do SSOT em vez de devolver []", async () => {
    ssot.geocode.mockRejectedValue(new Error("provider down"));
    await expect(service.geocode("Rua X")).rejects.toThrow("provider down");
  });

  it("forwardGeocode propaga erro em vez de devolver null", async () => {
    ssot.geocode.mockRejectedValue(new Error("db down"));
    await expect(service.forwardGeocode("Rua X")).rejects.toThrow("db down");
  });

  it("geocode devolve [] só quando o SSOT comprova nenhum resultado", async () => {
    ssot.geocode.mockResolvedValue([]);
    await expect(service.geocode("nada")).resolves.toEqual([]);
    await expect(service.forwardGeocode("nada")).resolves.toBeNull();
  });

  it("geocode mapeia resultado válido", async () => {
    ssot.geocode.mockResolvedValue([validResult]);
    const [result] = await service.geocode("Rua X");
    expect(result).toMatchObject({
      latitude: -12.99,
      longitude: -38.45,
      city: "Salvador",
      locationId: "loc-1",
      territoryStatus: "matched",
    });
  });

  it.each([
    ["NaN", { latitude: Number.NaN, longitude: -38.45 }],
    ["Infinity", { latitude: -12.99, longitude: Number.POSITIVE_INFINITY }],
    ["fora do WGS84", { latitude: -91, longitude: -38.45 }],
    ["ausente", undefined],
  ])("geocode lança com coordenada %s no payload", async (_label, coordinates) => {
    ssot.geocode.mockResolvedValue([{ ...validResult, coordinates }]);
    await expect(service.geocode("Rua X")).rejects.toThrow(/coordenadas inválidas/);
  });

  it("reverseGeocode propaga erro do SSOT em vez de devolver null", async () => {
    ssot.reverseGeocode.mockRejectedValue(new Error("provider down"));
    await expect(service.reverseGeocode(-12.99, -38.45)).rejects.toThrow("provider down");
  });

  it("reverseGeocode devolve null só na ausência comprovada", async () => {
    ssot.reverseGeocode.mockResolvedValue(null);
    await expect(service.reverseGeocode(-12.99, -38.45)).resolves.toBeNull();
  });

  it("reverseGeocode mapeia resultado válido", async () => {
    ssot.reverseGeocode.mockResolvedValue(validResult);
    await expect(service.reverseGeocode(-12.99, -38.45)).resolves.toMatchObject({
      city: "Salvador",
      locationId: "loc-1",
    });
  });

  it.each([
    [Number.NaN, -38.45],
    [-12.99, Number.POSITIVE_INFINITY],
    [-91, -38.45],
    [-12.99, 181],
  ])("reverseGeocode lança RangeError sem chamar o SSOT p/ (%s, %s)", async (lat, lng) => {
    await expect(service.reverseGeocode(lat, lng)).rejects.toThrow(RangeError);
    expect(ssot.reverseGeocode).not.toHaveBeenCalled();
  });
});
