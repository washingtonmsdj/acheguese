import { beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({
  active: null as unknown,
  getLocationById: vi.fn(),
}));

vi.mock("@/core/location/services/BaseLocationService", () => ({
  BaseLocationService: class {
    locationService = { getLocationById: state.getLocationById };
    getActiveLocation() {
      return state.active;
    }
  },
}));

import { MobilityLocationService } from "../MobilityLocationService";

function loc(over: Record<string, unknown>) {
  return {
    id: "loc-1",
    parent_id: null,
    type: "city",
    slug: "x",
    name: "X",
    full_name: "X",
    geographic_path: "x",
    status: "active",
    metadata: {},
    created_at: "2026-01-01T00:00:00Z",
    updated_at: "2026-01-01T00:00:00Z",
    ...over,
  };
}

describe("MobilityLocationService.getOperationalLocationId (onda310b)", () => {
  const service = new MobilityLocationService();

  beforeEach(() => {
    state.active = null;
    state.getLocationById.mockReset();
  });

  it("sem localização ativa = null comprovado", async () => {
    await expect(service.getOperationalLocationId()).resolves.toBeNull();
  });

  it("cidade ativa retorna o próprio city_id", async () => {
    state.active = loc({ id: "city-1", type: "city" });
    await expect(service.getOperationalLocationId()).resolves.toBe("city-1");
    expect(state.getLocationById).not.toHaveBeenCalled();
  });

  it("distrito promove para a cidade pai provada", async () => {
    state.active = loc({ id: "dist-1", type: "district", parent_id: "city-1" });
    state.getLocationById.mockResolvedValue({
      location: loc({ id: "city-1", type: "city" }),
    });
    await expect(service.getOperationalLocationId()).resolves.toBe("city-1");
  });

  it("erro ao resolver a cidade pai propaga (nunca devolve o district_id)", async () => {
    state.active = loc({ id: "dist-1", type: "district", parent_id: "city-1" });
    state.getLocationById.mockRejectedValue(new Error("lookup down"));
    await expect(service.getOperationalLocationId()).rejects.toThrow("lookup down");
  });

  it("distrito sem parent_id não vira cidade por chute", async () => {
    state.active = loc({ id: "dist-1", type: "neighborhood", parent_id: null });
    await expect(service.getOperationalLocationId()).rejects.toThrow();
    expect(state.getLocationById).not.toHaveBeenCalled();
  });

  it("pai que não é cidade (ou é outra linha) não prova city_id", async () => {
    state.active = loc({ id: "dist-1", type: "district", parent_id: "state-1" });
    state.getLocationById.mockResolvedValue({
      location: loc({ id: "state-1", type: "state" }),
    });
    await expect(service.getOperationalLocationId()).rejects.toThrow();

    state.getLocationById.mockResolvedValue({
      location: loc({ id: "city-outra", type: "city" }),
    });
    await expect(service.getOperationalLocationId()).rejects.toThrow();
  });

  it("estado/país ativo não é afirmado como cidade", async () => {
    state.active = loc({ id: "state-1", type: "state" });
    await expect(service.getOperationalLocationId()).rejects.toThrow();
    state.active = loc({ id: "country-1", type: "country" });
    await expect(service.getOperationalLocationId()).rejects.toThrow();
  });
});
