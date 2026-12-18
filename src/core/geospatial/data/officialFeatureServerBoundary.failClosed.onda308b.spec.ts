import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Location } from "@/core/location/types";

const mocks = vi.hoisted(() => ({
  fetchJsonBounded: vi.fn(),
}));

vi.mock("@/shared/utils/boundedJsonFetch", () => ({
  fetchJsonBounded: mocks.fetchJsonBounded,
}));

const VALID_RING = [
  [-38.52, -12.98],
  [-38.5, -12.98],
  [-38.5, -12.96],
  [-38.52, -12.98],
];

function makeLocation(metadata: Record<string, unknown>): Location {
  return {
    id: "loc-1",
    name: "Salvador",
    metadata: {
      official: true,
      source_url: "https://geo.example.com/arcgis/rest/services/Limites/FeatureServer/0",
      source_object_id: 7,
      center_latitude: -12.97,
      center_longitude: -38.51,
      ...metadata,
    },
  } as unknown as Location;
}

function feature(objectId: unknown, coordinates: unknown, type = "Polygon") {
  return {
    properties: { OBJECTID: objectId },
    geometry: { type, coordinates },
  };
}

async function load(location: Location) {
  vi.resetModules();
  const mod = await import("./officialFeatureServerBoundary");
  return mod.loadOfficialFeatureServerBoundaries([location]);
}

describe("officialFeatureServerBoundary — fail-closed (onda 308B)", () => {
  beforeEach(() => {
    mocks.fetchJsonBounded.mockReset();
  });

  it("aceita polígono válido e usa o centro declarado válido", async () => {
    mocks.fetchJsonBounded.mockResolvedValue({
      ok: true,
      status: 200,
      data: { features: [feature(7, [VALID_RING])] },
    });

    const result = await load(makeLocation({}));

    expect(result.get("loc-1")?.rings).toEqual([
      VALID_RING.map(([lng, lat]) => [lat, lng]),
    ]);
    expect(result.get("loc-1")?.center).toEqual([-12.97, -38.51]);
  });

  it("rejeita anel com coordenada fora do WGS84 em vez de mutilar o limite", async () => {
    const ring = [...VALID_RING.slice(0, 3), [-38.52, 999]];
    mocks.fetchJsonBounded.mockResolvedValue({
      ok: true,
      status: 200,
      data: { features: [feature(7, [ring])] },
    });

    const result = await load(makeLocation({}));

    expect(result.has("loc-1")).toBe(false);
  });

  it("rejeita anel com ponto malformado em vez de descartar o ponto em silêncio", async () => {
    const ring = [...VALID_RING.slice(0, 3), ["-38.52", -12.98]];
    mocks.fetchJsonBounded.mockResolvedValue({
      ok: true,
      status: 200,
      data: { features: [feature(7, [ring])] },
    });

    const result = await load(makeLocation({}));

    expect(result.has("loc-1")).toBe(false);
  });

  it("rejeita MultiPolygon com um anel inválido (nunca limite parcial como completo)", async () => {
    const badRing = [
      [-38.52, -12.98],
      [-38.5, -12.98],
      [-181, -12.96],
    ];
    mocks.fetchJsonBounded.mockResolvedValue({
      ok: true,
      status: 200,
      data: { features: [feature(7, [[VALID_RING], [badRing]], "MultiPolygon")] },
    });

    const result = await load(makeLocation({}));

    expect(result.has("loc-1")).toBe(false);
  });

  it("ignora centro declarado fora do WGS84 e usa o centro calculado dos anéis", async () => {
    mocks.fetchJsonBounded.mockResolvedValue({
      ok: true,
      status: 200,
      data: { features: [feature(7, [VALID_RING])] },
    });

    const result = await load(
      makeLocation({ center_latitude: 999, center_longitude: -38.51 }),
    );

    const center = result.get("loc-1")?.center;
    expect(center).toBeDefined();
    expect(center?.[0]).toBeGreaterThanOrEqual(-90);
    expect(center?.[0]).toBeLessThanOrEqual(90);
    expect(center?.[0]).toBeCloseTo(-12.975, 3);
  });

  it("OBJECTID booleano não casa com o território pedido", async () => {
    mocks.fetchJsonBounded.mockResolvedValue({
      ok: true,
      status: 200,
      data: { features: [feature(true, [VALID_RING])] },
    });

    const result = await load(makeLocation({ source_object_id: 1 }));

    expect(result.has("loc-1")).toBe(false);
  });

  it("source_object_id não-decimal não dispara busca nem casa território", async () => {
    mocks.fetchJsonBounded.mockResolvedValue({
      ok: true,
      status: 200,
      data: { features: [feature(16, [VALID_RING])] },
    });

    const result = await load(makeLocation({ source_object_id: "0x10" }));

    expect(mocks.fetchJsonBounded).not.toHaveBeenCalled();
    expect(result.has("loc-1")).toBe(false);
  });

  it("features duplicadas conflitantes para o mesmo OBJECTID são rejeitadas", async () => {
    const otherRing = [
      [-40.0, -10.0],
      [-39.9, -10.0],
      [-39.9, -9.9],
      [-40.0, -10.0],
    ];
    mocks.fetchJsonBounded.mockResolvedValue({
      ok: true,
      status: 200,
      data: { features: [feature(7, [VALID_RING]), feature(7, [otherRing])] },
    });

    const result = await load(makeLocation({}));

    expect(result.has("loc-1")).toBe(false);
  });
});
