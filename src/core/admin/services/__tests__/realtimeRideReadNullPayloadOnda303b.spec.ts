import { beforeEach, describe, expect, it, vi } from "vitest";

// Onda 303B Mobilidade-2: payload nulo/sem lista sem erro não é
// "nenhuma corrida" — erro ≠ vazio no leitor realtime do admin.
// A exaustão por páginas está travada na spec onda 15; aqui fica a
// honestidade do payload e a fronteira exata de página (1000 linhas
// exige a página seguinte, mesmo vazia, para provar o fim).

type Payload = { data: unknown; error: { message: string } | null };

const store = vi.hoisted(() => ({
  payloads: [] as Payload[],
  ranges: [] as Array<[number, number]>,
}));

class FakeBuilder implements PromiseLike<Payload> {
  select() {
    return this;
  }
  in() {
    return this;
  }
  order() {
    return this;
  }
  range(from: number, to: number) {
    store.ranges.push([from, to]);
    return this;
  }
  then<TResult1 = Payload, TResult2 = never>(
    onfulfilled?: ((value: Payload) => TResult1 | PromiseLike<TResult1>) | null,
    onrejected?: ((reason: unknown) => TResult2 | PromiseLike<TResult2>) | null,
  ): Promise<TResult1 | TResult2> {
    const payload = store.payloads.shift() ?? { data: [], error: null };
    return Promise.resolve(payload).then(onfulfilled, onrejected);
  }
}

vi.mock("@/integrations/supabase", () => ({
  supabase: { from: () => new FakeBuilder() },
}));

vi.mock("@/shared/utils/logger", () => ({
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() },
}));

import { AdminMobilityRealtimeRideReadService } from "../AdminMobilityRealtimeRideReadService";

const metricRow = {
  status: "completed",
  created_at: "2026-12-10T12:00:00.000Z",
  updated_at: "2026-12-10T12:00:00.000Z",
  completed_at: "2026-12-10T12:00:00.000Z",
  cancelled_at: null,
  final_price: 20,
  actual_fare: 20,
  driver_assigned_at: null,
  driver_accepted_at: null,
};

beforeEach(() => {
  store.payloads = [];
  store.ranges = [];
});

describe("AdminMobilityRealtimeRideReadService — payload honesto (onda 303B)", () => {
  it("listMetricRows lança com payload nulo sem erro", async () => {
    store.payloads = [{ data: null, error: null }];
    await expect(
      AdminMobilityRealtimeRideReadService.listMetricRows(),
    ).rejects.toThrow("payload sem lista");
  });

  it("listOpenRideRows lança com payload nulo sem erro", async () => {
    store.payloads = [{ data: null, error: null }];
    await expect(
      AdminMobilityRealtimeRideReadService.listOpenRideRows(),
    ).rejects.toThrow("payload sem lista");
  });

  it("payload que não é lista lança em vez de virar vazio", async () => {
    store.payloads = [{ data: { status: "completed" }, error: null }];
    await expect(
      AdminMobilityRealtimeRideReadService.listMetricRows(),
    ).rejects.toThrow("payload sem lista");
  });

  it("página cheia exata busca a seguinte e só então afirma o total", async () => {
    store.payloads = [
      { data: Array.from({ length: 1000 }, () => ({ ...metricRow })), error: null },
      { data: [{ ...metricRow }], error: null },
    ];
    const rows = await AdminMobilityRealtimeRideReadService.listMetricRows();
    expect(rows).toHaveLength(1001);
    expect(store.ranges).toEqual([
      [0, 999],
      [1000, 1999],
    ]);
  });

  it("payload nulo na segunda página lança sem devolver parcial", async () => {
    store.payloads = [
      { data: Array.from({ length: 1000 }, () => ({ ...metricRow })), error: null },
      { data: null, error: null },
    ];
    await expect(
      AdminMobilityRealtimeRideReadService.listMetricRows(),
    ).rejects.toThrow("payload sem lista");
  });

  it("vazio comprovado continua []", async () => {
    store.payloads = [{ data: [], error: null }];
    await expect(
      AdminMobilityRealtimeRideReadService.listOpenRideRows(),
    ).resolves.toEqual([]);
  });
});
