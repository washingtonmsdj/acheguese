import { describe, expect, it, vi } from "vitest";
import { LocationContextStore } from "./LocationContextStore";
import { LocationStatus, LocationType, type Location } from "../types";

function validLocation(overrides: Partial<Location> = {}): Location {
  return {
    id: "loc-barra",
    parent_id: "loc-salvador",
    type: LocationType.NEIGHBORHOOD,
    slug: "barra",
    name: "Barra",
    full_name: "Barra, Salvador - BA",
    geographic_path: "/br/ba/salvador/barra",
    status: LocationStatus.ACTIVE,
    metadata: { center_latitude: -13.01, center_longitude: -38.53 },
    created_at: "2026-01-01T00:00:00.000Z",
    updated_at: "2026-01-01T00:00:00.000Z",
    ...overrides,
  };
}

describe("LocationContextStore fail-closed (onda 313B)", () => {
  it("aceita location ativa válida e expõe snapshot estável", () => {
    const store = new LocationContextStore();
    store.setActiveLocation(validLocation());
    expect(store.getActiveLocation()?.id).toBe("loc-barra");
    expect(store.getActiveTerritory()).toBe(store.getActiveTerritory());
    expect(store.getError()).toBeNull();
  });

  it("rejeita identidade territorial inválida sem trocar o território anterior", () => {
    const store = new LocationContextStore();
    store.setActiveLocation(validLocation());
    const invalid = [
      validLocation({ id: "  " }),
      validLocation({ slug: "../admin" }),
      validLocation({ name: "" }),
      validLocation({ geographic_path: "/ba/../admin" }),
      validLocation({ geographic_path: "/br/ba/salvador/pituba" }),
      validLocation({ type: "planet" as LocationType }),
      validLocation({ parent_id: 42 as unknown as string }),
      "barra" as unknown as Location,
    ];
    for (const location of invalid) {
      expect(() => store.setActiveLocation(location)).toThrow();
      expect(store.getActiveLocation()?.id).toBe("loc-barra");
      expect(store.getError()).not.toBeNull();
    }
  });

  it("location inativa continua rejeitada e não vira território ativo", () => {
    const store = new LocationContextStore();
    expect(() =>
      store.setActiveLocation(validLocation({ status: LocationStatus.INACTIVE })),
    ).toThrow();
    expect(store.getActiveTerritory()).toBeNull();
  });

  it("mutação externa não corrompe o SSOT (cópia congelada)", () => {
    const store = new LocationContextStore();
    const location = validLocation();
    store.setActiveLocation(location);
    location.id = "loc-outro";
    (location.metadata as Record<string, unknown>).center_latitude = 999;
    const active = store.getActiveLocation();
    expect(active?.id).toBe("loc-barra");
    expect(active?.metadata.center_latitude).toBe(-13.01);
    expect(Object.isFrozen(active)).toBe(true);
    expect(() => {
      (active as Location).slug = "pituba";
    }).toThrow();
    expect(store.getActiveLocation()?.slug).toBe("barra");
  });

  it("modo territorial inválido é rejeitado e mantém o anterior", () => {
    const store = new LocationContextStore();
    store.setTerritoryMode("bairro");
    for (const mode of ["grupo", "", undefined, 1]) {
      expect(() =>
        store.setTerritoryMode(mode as never),
      ).toThrow();
      expect(store.getTerritoryMode()).toBe("bairro");
    }
    store.setTerritoryMode(null);
    expect(store.getTerritoryMode()).toBeNull();
  });

  it("listener que lança não bloqueia os demais nem finge falha do setter", () => {
    const store = new LocationContextStore();
    const healthy = vi.fn();
    store.subscribe(() => {
      throw new Error("listener quebrado");
    });
    store.subscribe(healthy);
    expect(() => store.setTerritoryMode("cidade")).not.toThrow();
    expect(healthy).toHaveBeenCalledTimes(1);
    expect(store.getTerritoryMode()).toBe("cidade");
  });

  it("subscribe rejeita não-função; unsubscribe é idempotente", () => {
    const store = new LocationContextStore();
    expect(() => store.subscribe(null as never)).toThrow();
    const listener = vi.fn();
    const unsubscribe = store.subscribe(listener);
    unsubscribe();
    unsubscribe();
    store.setTerritoryMode("bairro");
    expect(listener).not.toHaveBeenCalled();
  });

  it("clear limpa território, modo e erro", () => {
    const store = new LocationContextStore();
    store.setActiveLocation(validLocation());
    store.setTerritoryMode("bairro");
    store.clearActiveTerritory();
    expect(store.getActiveTerritory()).toBeNull();
    expect(store.getTerritoryMode()).toBeNull();
    expect(store.getError()).toBeNull();
  });
});
