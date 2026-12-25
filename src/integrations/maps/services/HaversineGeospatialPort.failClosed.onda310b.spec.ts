import { describe, expect, it, vi } from "vitest";
import { HaversineGeospatialPort } from "./HaversineGeospatialPort";
import type { ILocationRepository } from "@/core/location/repositories/ILocationRepository";
type Location = NonNullable<Awaited<ReturnType<ILocationRepository["findById"]>>>;

function location(id: string, metadata: Record<string, unknown>): Location {
  return { id, metadata } as Location;
}

function portWith(locations: Record<string, Location>) {
  const repository = {
    findById: vi.fn(async (id: string) => locations[id] ?? null),
  } as unknown as ILocationRepository;
  return new HaversineGeospatialPort(repository);
}

const salvador = { center_latitude: -12.9714, center_longitude: -38.5014 };
const feira = { center_latitude: -12.2664, center_longitude: -38.9663 };

describe("HaversineGeospatialPort fail-closed (onda 310B)", () => {
  it("lê o centro territorial SSOT (center_latitude/longitude) e calcula distância real", async () => {
    const port = portWith({ a: location("a", salvador), b: location("b", feira) });
    const distance = await port.calculateDistance("a", "b");
    expect(distance).toBeGreaterThan(80);
    expect(distance).toBeLessThan(110);
    await expect(port.isWithinRadius("a", "b", 100)).resolves.toBe(true);
    await expect(port.isWithinRadius("a", "b", 50)).resolves.toBe(false);
  });

  it("não inventa coordenada de metadata.canonical_* (fonte que ninguém popula)", async () => {
    const port = portWith({
      a: location("a", { canonical_lat: -12.9714, canonical_lng: -38.5014 }),
      b: location("b", feira),
    });
    await expect(port.calculateDistance("a", "b")).rejects.toMatchObject({
      code: "COORDINATES_NOT_FOUND",
    });
  });

  it.each([
    ["string vazia", { center_latitude: " ", center_longitude: -38.5014 }],
    ["string numérica", { center_latitude: "-12.9714", center_longitude: -38.5014 }],
    ["booleano", { center_latitude: true, center_longitude: -38.5014 }],
    ["NaN", { center_latitude: Number.NaN, center_longitude: -38.5014 }],
    ["fora do WGS84", { center_latitude: -91, center_longitude: -38.5014 }],
    ["longitude fora do WGS84", { center_latitude: -12.9714, center_longitude: 181 }],
    ["ausente", {}],
  ])("coordenada inválida (%s) falha fechado, sem distância inventada", async (_label, metadata) => {
    const port = portWith({ a: location("a", metadata), b: location("b", feira) });
    await expect(port.calculateDistance("a", "b")).rejects.toMatchObject({
      code: "COORDINATES_NOT_FOUND",
    });
  });

  it("aceita coordenada zero legítima (não é ausência)", async () => {
    const port = portWith({
      a: location("a", { center_latitude: 0, center_longitude: 0 }),
      b: location("b", { center_latitude: 0, center_longitude: 1 }),
    });
    await expect(port.calculateDistance("a", "b")).resolves.toBeCloseTo(111.19, 1);
  });

  it.each([Number.NaN, Number.POSITIVE_INFINITY, 0, 101])(
    "raio inválido (%s) é INVALID_RADIUS, nunca comparação falsa",
    async (radius) => {
      const port = portWith({ a: location("a", salvador), b: location("b", feira) });
      await expect(port.isWithinRadius("a", "b", radius)).rejects.toMatchObject({
        code: "INVALID_RADIUS",
      });
    },
  );

  it("location inexistente continua LOCATION_NOT_FOUND", async () => {
    const port = portWith({ b: location("b", feira) });
    await expect(port.calculateDistance("a", "b")).rejects.toMatchObject({
      code: "LOCATION_NOT_FOUND",
    });
  });
});
