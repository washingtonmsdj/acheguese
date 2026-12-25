import { describe, expect, it } from "vitest";

import { NEARBY_REFERENCE_TTL_MS } from "../config/nearbyConfig";
import {
  formatNearbyReferenceAge,
  isNearbyReferenceExpired,
  parseNearbyReference,
  type NearbyReference,
} from "./nearbyReference";

const NOW = 1_800_000_000_000;

function reference(
  overrides: Partial<NearbyReference> = {},
): NearbyReference {
  return {
    type: "gps",
    label: "Pituba, Salvador",
    latitude: -13.003,
    longitude: -38.458,
    savedAt: NOW,
    ...overrides,
  };
}

describe("parseNearbyReference", () => {
  it("aceita referência fresca de GPS e de endereço", () => {
    expect(parseNearbyReference(JSON.stringify(reference()), NOW)).toEqual(
      reference(),
    );
    const address = reference({ type: "address", label: "Rua A, 10" });
    expect(parseNearbyReference(JSON.stringify(address), NOW)).toEqual(
      address,
    );
  });

  it("descarta GPS vencido pelo TTL em vez de tratar como atual", () => {
    const stale = reference({
      savedAt: NOW - NEARBY_REFERENCE_TTL_MS.gps,
    });
    expect(parseNearbyReference(JSON.stringify(stale), NOW)).toBeNull();
    const almostStale = reference({
      savedAt: NOW - NEARBY_REFERENCE_TTL_MS.gps + 1,
    });
    expect(parseNearbyReference(JSON.stringify(almostStale), NOW)).toEqual(
      almostStale,
    );
  });

  it("endereço vive mais que GPS, mas também expira", () => {
    const olderThanGpsTtl = reference({
      type: "address",
      savedAt: NOW - NEARBY_REFERENCE_TTL_MS.gps - 1,
    });
    expect(
      parseNearbyReference(JSON.stringify(olderThanGpsTtl), NOW),
    ).toEqual(olderThanGpsTtl);
    const expired = reference({
      type: "address",
      savedAt: NOW - NEARBY_REFERENCE_TTL_MS.address,
    });
    expect(parseNearbyReference(JSON.stringify(expired), NOW)).toBeNull();
  });

  it("descarta formato legado sem savedAt (idade desconhecida)", () => {
    const legacy = {
      type: "gps",
      label: "Sua localização atual",
      latitude: -13.003,
      longitude: -38.458,
    };
    expect(parseNearbyReference(JSON.stringify(legacy), NOW)).toBeNull();
  });

  it("descarta timestamp futuro, tipo/rótulo/coordenadas inválidos e lixo", () => {
    const cases: unknown[] = [
      reference({ savedAt: NOW + 1 }),
      { ...reference(), type: "territory" },
      reference({ label: "  " }),
      reference({ latitude: 91 }),
      reference({ longitude: Number.NaN }),
      reference({ latitude: 0, longitude: 0 }),
      null,
      "texto",
      42,
    ];
    for (const value of cases) {
      expect(parseNearbyReference(JSON.stringify(value), NOW)).toBeNull();
    }
    expect(parseNearbyReference("{quebrado", NOW)).toBeNull();
    expect(parseNearbyReference(null, NOW)).toBeNull();
    expect(parseNearbyReference("", NOW)).toBeNull();
  });
});

describe("isNearbyReferenceExpired / formatNearbyReferenceAge", () => {
  it("expira exatamente no limite do TTL", () => {
    const ref = reference();
    expect(
      isNearbyReferenceExpired(ref, NOW + NEARBY_REFERENCE_TTL_MS.gps - 1),
    ).toBe(false);
    expect(
      isNearbyReferenceExpired(ref, NOW + NEARBY_REFERENCE_TTL_MS.gps),
    ).toBe(true);
  });

  it("rotula a idade em vez de fingir atualidade", () => {
    const ref = reference();
    expect(formatNearbyReferenceAge(ref, NOW)).toBe("agora mesmo");
    expect(formatNearbyReferenceAge(ref, NOW + 59_000)).toBe("agora mesmo");
    expect(formatNearbyReferenceAge(ref, NOW + 12 * 60_000)).toBe("há 12 min");
    expect(formatNearbyReferenceAge(ref, NOW + 60 * 60_000)).toBe("há 1 h");
    expect(
      formatNearbyReferenceAge(
        reference({ type: "address" }),
        NOW + 5 * 60 * 60_000,
      ),
    ).toBe("há 5 h");
  });
});
