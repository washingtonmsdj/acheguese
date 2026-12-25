import { beforeEach, describe, expect, it, vi } from "vitest";

type QueryConfig = {
  queryKey: unknown[];
  queryFn: () => Promise<unknown>;
  enabled: boolean;
};
const hoisted = vi.hoisted(() => ({
  captured: null as QueryConfig | null,
  service: {
    geocode: vi.fn(async (): Promise<unknown> => []),
    reverseGeocode: vi.fn(async (): Promise<unknown> => null),
  },
}));
const service = hoisted.service;
const captured = () => hoisted.captured;

vi.mock("@tanstack/react-query", () => ({
  useQuery: (config: QueryConfig) => {
    hoisted.captured = config;
    return config;
  },
}));
vi.mock("@/core/location/services/LocationGeocodingService", () => ({
  locationGeocodingService: hoisted.service,
}));

import { useGeocoding, useReverseGeocoding } from "./useGeocoding";

const asAny = (v: unknown) => v as never;
const VALID = {
  displayAddress: " Rua A, 10 - Pituba, Salvador ",
  coordinates: { latitude: -12.9714, longitude: -38.5014 },
  confidence: 0.9,
  source: "viacep",
  providerAddress: { street: " Rua A ", number: "10", complement: null },
  systemAddress: {
    neighborhood: "Pituba",
    city: "Salvador",
    state: "Bahia",
    country: "Brasil",
    postalCode: "41830-000",
  },
};

beforeEach(() => {
  hoisted.captured = null;
  vi.clearAllMocks();
  service.geocode.mockResolvedValue([VALID]);
  service.reverseGeocode.mockResolvedValue(VALID);
});

describe("useGeocoding fail-closed (onda 329B)", () => {
  it("resultado válido passa com fonte real (viacep não vira nominatim)", async () => {
    useGeocoding({ address: "  Rua A, Salvador " });
    expect(captured()?.enabled).toBe(true);
    await expect(captured()!.queryFn()).resolves.toEqual({
      coordinates: { latitude: -12.9714, longitude: -38.5014 },
      address: {
        street: "Rua A",
        number: "10",
        complement: undefined,
        neighborhood: "Pituba",
        city: "Salvador",
        state: "Bahia",
        country: "Brasil",
        postal_code: "41830-000",
        formatted: "Rua A, 10 - Pituba, Salvador",
      },
      confidence: 0.9,
      source: "viacep",
    });
    expect(service.geocode).toHaveBeenCalledWith({
      query: "Rua A, Salvador",
      country: "BR",
      limit: 1,
    });
  });

  it("lista vazia provada é null; lista malformada é erro, nunca vazio", async () => {
    service.geocode.mockResolvedValue([]);
    useGeocoding({ address: "Rua A" });
    await expect(captured()!.queryFn()).resolves.toBeNull();

  });

  it.each([null, undefined, {}, "x", [null], [42]])(
    "lista malformada (%s) é erro",
    async (bad) => {
      service.geocode.mockResolvedValue(bad);
      useGeocoding({ address: "Rua A" });
      await expect(captured()!.queryFn()).rejects.toThrow();
    },
  );

  it.each([
    { latitude: 0, longitude: 0 },
    { latitude: 999, longitude: -38 },
    { latitude: Number.NaN, longitude: -38 },
    { latitude: "-12.97", longitude: -38 },
    null,
    undefined,
  ])(
    "coordenada não provada (%s) nunca vira referência de proximidade",
    async (coordinates) => {
      service.geocode.mockResolvedValue([{ ...VALID, coordinates }]);
      useGeocoding({ address: "Rua A" });
      await expect(captured()!.queryFn()).rejects.toThrow(/coordenada/);
    },
  );

  it.each([
    { source: "cache" },
    { source: "manual" },
    { source: undefined },
    { confidence: Number.NaN },
    { confidence: 1.5 },
    { confidence: -0.1 },
    { confidence: "0.9" },
    { displayAddress: "  " },
    { providerAddress: null },
    { systemAddress: undefined },
    { providerAddress: { street: 42 } },
  ])(
    "fonte/confiança inválida (%s) é erro, nunca inventada",
    async (patch) => {
      service.geocode.mockResolvedValue([{ ...VALID, ...patch }]);
      useGeocoding({ address: "Rua A" });
      await expect(captured()!.queryFn()).rejects.toThrow();
    },
  );

  it.each([
    null,
    undefined,
    {},
    { address: 42 },
    { address: "  ab " },
    { address: "Rua A", enabled: "false" },
    { address: "Rua A", enabled: 1 },
    { address: "Rua A", countryCode: "BRA" },
    { address: "Rua A", countryCode: 55 },
    { address: "Rua A", countryCode: "" },
  ])("opções malformadas (%s) desabilitam sem quebrar", (options) => {
    expect(() => useGeocoding(asAny(options))).not.toThrow();
    expect(captured()?.enabled).toBe(false);
  });

  it("countryCode válido normaliza e habilita", () => {
    useGeocoding({ address: "Rua A", countryCode: " us " });
    expect(captured()?.enabled).toBe(true);
    expect(captured()?.queryKey).toEqual(["geocoding", "Rua A", "US"]);
  });
});

describe("useReverseGeocoding fail-closed (onda 329B)", () => {
  it("coordenada válida busca e devolve fonte real", async () => {
    useReverseGeocoding({ coordinates: { latitude: -12.9714, longitude: -38.5014 } });
    expect(captured()?.enabled).toBe(true);
    const result = (await captured()!.queryFn()) as { source: string };
    expect(result.source).toBe("viacep");
    expect(service.reverseGeocode).toHaveBeenCalledWith({
      latitude: -12.9714,
      longitude: -38.5014,
    });
  });

  it.each([
    null,
    undefined,
    { latitude: 0, longitude: 0 },
    { latitude: 999, longitude: 0 },
    { latitude: Number.NaN, longitude: -38 },
    { latitude: "-12.97", longitude: -38 },
  ])(
    "coordenada não provada (%s) desabilita; nunca busca em 0,0/999/string",
    (coordinates) => {
      expect(() => useReverseGeocoding(asAny({ coordinates }))).not.toThrow();
      expect(captured()?.enabled).toBe(false);
    },
  );

  it("opções nulas desabilitam sem quebrar", () => {
    expect(() => useReverseGeocoding(asAny(null))).not.toThrow();
    expect(captured()?.enabled).toBe(false);
  });

  it("ausência provada é null; payload malformado é erro", async () => {
    service.reverseGeocode.mockResolvedValue(null);
    useReverseGeocoding({ coordinates: { latitude: -12.97, longitude: -38.5 } });
    await expect(captured()!.queryFn()).resolves.toBeNull();

  });

  it.each(["x", 42, { ...VALID, source: "cache" }, { ...VALID, confidence: 2 }])(
    "payload reverso malformado (%s) é erro",
    async (bad) => {
      service.reverseGeocode.mockResolvedValue(bad);
      useReverseGeocoding({ coordinates: { latitude: -12.97, longitude: -38.5 } });
      await expect(captured()!.queryFn()).rejects.toThrow();
    },
  );
});
