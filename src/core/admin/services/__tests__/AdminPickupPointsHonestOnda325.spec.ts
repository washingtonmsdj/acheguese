// Onda 325A — admin-painel: AdminPontosEmbarque honesto.
// Defeitos: data nula sem erro virava lista vazia (stats 0
// inventados); boolean null virava Inativo/sem abrigo; coordenada
// invalida virava NaN na tela; create sem ack anunciava sucesso
// sem prova; update vazio retornava sucesso silencioso; ack de
// update/delete aceitava qualquer linha.
import { beforeEach, describe, expect, it, vi } from "vitest";

type Payload = { data: unknown; error: unknown };

const state = vi.hoisted(() => ({
  payloads: [] as Payload[],
  calls: [] as string[],
}));

vi.mock("@/integrations/supabase", () => ({
  supabase: {
    from: () => {
      const builder: Record<string, unknown> = {};
      for (const method of ["select", "insert", "update", "delete", "eq", "order", "range"]) {
        builder[method] = () => {
          state.calls.push(method);
          return builder;
        };
      }
      builder.then = (resolve: (value: Payload) => void) => {
        resolve(state.payloads.shift() ?? { data: [], error: null });
      };
      return builder;
    },
  },
}));

vi.mock("@/shared/utils/logger", () => ({
  logger: { error: vi.fn(), warn: vi.fn(), info: vi.fn() },
}));

import { adminPickupPointsService } from "../AdminPickupPointsService";

const row = {
  id: "p1",
  location_id: "loc-a",
  name: "Ponto 1",
  description: null,
  address: "Rua X",
  latitude: -12.97,
  longitude: -38.5,
  type: "bus_stop",
  capacity: 10,
  has_shelter: true,
  has_bench: true,
  has_lighting: false,
  accessibility: false,
  active: true,
  photo_url: null,
  notes: null,
  created_at: "2026-01-01T00:00:00Z",
  updated_at: "2026-01-01T00:00:00Z",
  location: { name: "Local A" },
};

const input = {
  location_id: "loc-a",
  name: "Ponto 1",
  address: "Rua X",
  latitude: -12.97,
  longitude: -38.5,
  type: "bus_stop",
  capacity: 10,
  has_shelter: true,
  has_bench: true,
  has_lighting: false,
  accessibility: false,
  active: true,
};

beforeEach(() => {
  state.payloads = [];
  state.calls = [];
});

describe("AdminPickupPointsService honesto (onda 325A)", () => {
  it("data nula sem erro lanca em vez de lista vazia inventada", async () => {
    state.payloads = [{ data: null, error: null }];
    await expect(adminPickupPointsService.getAllPickupPoints("loc-a")).rejects.toThrow();
  });

  it("lista vazia real continua vazia e linha valida mapeia", async () => {
    state.payloads = [{ data: [], error: null }];
    await expect(adminPickupPointsService.getAllPickupPoints("loc-a")).resolves.toEqual([]);
    state.payloads = [{ data: [row], error: null }];
    const points = await adminPickupPointsService.getAllPickupPoints("loc-a");
    expect(points).toHaveLength(1);
    expect(points[0].active).toBe(true);
  });

  it("active null nao vira Inativo inventado", async () => {
    state.payloads = [{ data: [{ ...row, active: null }], error: null }];
    await expect(adminPickupPointsService.getAllPickupPoints("loc-a")).rejects.toThrow(/active/);
  });

  it("coordenada/capacidade invalidas lancam em vez de NaN/zero na tela", async () => {
    state.payloads = [{ data: [{ ...row, latitude: "abc" }], error: null }];
    await expect(adminPickupPointsService.getAllPickupPoints("loc-a")).rejects.toThrow(/latitude/);
    state.payloads = [{ data: [{ ...row, capacity: -1 }], error: null }];
    await expect(adminPickupPointsService.getAllPickupPoints("loc-a")).rejects.toThrow(/capacity/);
  });

  it("create sem ack exato nao anuncia sucesso", async () => {
    state.payloads = [{ data: [], error: null }];
    await expect(adminPickupPointsService.createPickupPoint(input)).rejects.toThrow(/nao comprovada/);
    state.payloads = [{ data: null, error: null }];
    await expect(adminPickupPointsService.createPickupPoint(input)).rejects.toThrow(/nao comprovada/);
    state.payloads = [{ data: [{ id: "p1" }], error: null }];
    await expect(adminPickupPointsService.createPickupPoint(input)).resolves.toBeUndefined();
    expect(state.calls).toContain("select");
  });

  it("create com coordenada NaN/fora do intervalo nem chama o servidor", async () => {
    await expect(
      adminPickupPointsService.createPickupPoint({ ...input, latitude: Number.NaN }),
    ).rejects.toThrow(/latitude/);
    await expect(
      adminPickupPointsService.createPickupPoint({ ...input, capacity: 1.5 }),
    ).rejects.toThrow(/capacity/);
    expect(state.calls).toEqual([]);
  });

  it("update vazio lanca em vez de sucesso silencioso", async () => {
    await expect(adminPickupPointsService.updatePickupPoint("p1", {})).rejects.toThrow(
      /update vazio/,
    );
  });

  it("ack de update/delete precisa ser exatamente uma linha", async () => {
    state.payloads = [{ data: [{ id: "p1" }, { id: "p2" }], error: null }];
    await expect(
      adminPickupPointsService.updatePickupPoint("p1", { active: false }),
    ).rejects.toThrow();
    state.payloads = [{ data: [{ id: "p1" }, { id: "p2" }], error: null }];
    await expect(adminPickupPointsService.deletePickupPoint("p1")).rejects.toThrow();
    state.payloads = [{ data: [{ id: "p1" }], error: null }];
    await expect(adminPickupPointsService.deletePickupPoint("p1")).resolves.toBeUndefined();
  });
});
