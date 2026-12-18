import { describe, expect, it } from "vitest";
import {
  isProvenDistanceMeters,
  resolveProvenDistanceMeters,
  sortBusinessesByProvenDistance,
  type BusinessWithDistance,
} from "../useBusinessDistance";
import type { Business } from "@/core/business/types/Business";
import type { UserPosition } from "../useUserPosition";

const user: UserPosition = {
  latitude: -12.9714,
  longitude: -38.5014,
  accuracy: 10,
  timestamp: 0,
};

function businessWithCoords(
  latitude: unknown,
  longitude: unknown,
): Pick<Business, "address"> {
  return {
    address: { latitude, longitude } as Business["address"],
  };
}

describe("resolveProvenDistanceMeters (onda330a)", () => {
  it("prova distância real entre pares válidos", () => {
    const distance = resolveProvenDistanceMeters(
      businessWithCoords(-12.98, -38.51),
      user,
    );
    expect(distance).not.toBeNull();
    expect(distance as number).toBeGreaterThan(0);
    expect(distance as number).toBeLessThan(5000);
  });

  it("coordenada impossível, sentinela 0,0 ou não-finita não é proximidade", () => {
    for (const [lat, lng] of [
      [999, -38.5],
      [-12.97, 999],
      [0, 0],
      [Number.NaN, -38.5],
      [-12.97, Number.POSITIVE_INFINITY],
      ["-12.97", -38.5],
      [null, -38.5],
      [-12.97, undefined],
    ] as const) {
      expect(resolveProvenDistanceMeters(businessWithCoords(lat, lng), user)).toBeNull();
    }
  });

  it("posição do usuário inválida não prova distância alguma", () => {
    const business = businessWithCoords(-12.98, -38.51);
    expect(
      resolveProvenDistanceMeters(business, { ...user, latitude: 999 }),
    ).toBeNull();
    expect(
      resolveProvenDistanceMeters(business, {
        ...user,
        latitude: 0,
        longitude: 0,
      }),
    ).toBeNull();
    expect(resolveProvenDistanceMeters(business, null)).toBeNull();
  });

  it("eixo zero sozinho é lugar real (equador/meridiano)", () => {
    expect(
      resolveProvenDistanceMeters(businessWithCoords(0, -38.5), user),
    ).not.toBeNull();
  });
});

describe("sortBusinessesByProvenDistance (onda330a)", () => {
  it("ordenada só por distância provada; não provada vai ao fim sem envenenar", () => {
    const items = [
      { id: "nan", distance: Number.NaN },
      { id: "far", distance: 3000 },
      { id: "null", distance: null },
      { id: "near", distance: 500 },
      { id: "negative", distance: -10 },
      { id: "infinite", distance: Number.POSITIVE_INFINITY },
    ] as unknown as BusinessWithDistance[];

    expect(sortBusinessesByProvenDistance(items).map((item) => item.id)).toEqual([
      "near",
      "far",
      "nan",
      "null",
      "negative",
      "infinite",
    ]);
  });

  it("isProvenDistanceMeters só aceita finito >= 0", () => {
    expect(isProvenDistanceMeters(0)).toBe(true);
    expect(isProvenDistanceMeters(1200)).toBe(true);
    expect(isProvenDistanceMeters(null)).toBe(false);
    expect(isProvenDistanceMeters(Number.NaN)).toBe(false);
    expect(isProvenDistanceMeters(-1)).toBe(false);
    expect(isProvenDistanceMeters(Number.POSITIVE_INFINITY)).toBe(false);
  });
});
