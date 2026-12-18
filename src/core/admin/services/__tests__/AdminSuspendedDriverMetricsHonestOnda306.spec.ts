import { beforeEach, describe, expect, it, vi } from "vitest";

// Onda 306A admin-painel: metricas de motoristas suspensos.
// - A intersecao driver_data era uma consulta unica sem order/range:
//   acima de 1000 suspensos o PostgREST truncava e os demais sumiam
//   do painel em silencio.
// - `data ?? []` nas tres leituras transformava payload nulo (sem
//   erro) em "nenhum suspenso" / contagens 0 / taxa 0% inventados.
// - Linha malformada/fora do pedido/duplicada era ignorada ou
//   contada, afirmando metrica parcial como real.
// Contrato: leitura exaustiva (chunk de ids + order/range), erro,
// payload nulo ou linha invalida em qualquer pagina rejeitam.

type Row = Record<string, unknown>;

const state = vi.hoisted(() => ({
  tables: {} as Record<string, Row[]>,
  nullTables: new Set<string>(),
  rawTables: new Set<string>(),
  failQuery: null as { table: string; nth: number } | null,
  queryCounts: {} as Record<string, number>,
}));

class FakeBuilder implements PromiseLike<{ data: Row[] | null; error: { message: string } | null }> {
  private filters: Array<(row: Row) => boolean> = [];
  private orderColumn: string | null = null;
  private rangeSpec: [number, number] | null = null;

  constructor(private table: string) {}

  select() { return this; }
  eq(column: string, value: unknown) {
    this.filters.push((row) => row[column] === value);
    return this;
  }
  in(column: string, values: readonly unknown[]) {
    this.filters.push((row) => values.includes(row[column]));
    return this;
  }
  order(column: string) { this.orderColumn = column; return this; }
  range(from: number, to: number) { this.rangeSpec = [from, to]; return this; }

  then<TResult1, TResult2>(
    onfulfilled?: ((value: { data: Row[] | null; error: { message: string } | null }) => TResult1 | PromiseLike<TResult1>) | null,
    onrejected?: ((reason: unknown) => TResult2 | PromiseLike<TResult2>) | null,
  ): Promise<TResult1 | TResult2> {
    return Promise.resolve().then(() => {
      state.queryCounts[this.table] = (state.queryCounts[this.table] ?? 0) + 1;
      if (
        state.failQuery &&
        state.failQuery.table === this.table &&
        state.queryCounts[this.table] === state.failQuery.nth
      ) {
        return { data: null, error: { message: "boom" } };
      }
      if (state.nullTables.has(this.table)) return { data: null, error: null };
      let rows = state.rawTables.has(this.table)
        ? [...(state.tables[this.table] ?? [])]
        : (state.tables[this.table] ?? []).filter((row) =>
            this.filters.every((filter) => filter(row)),
          );
      if (this.orderColumn) {
        const column = this.orderColumn;
        rows = [...rows].sort((a, b) => String(a[column]).localeCompare(String(b[column])));
      }
      // PostgREST default cap when no range is given.
      rows = this.rangeSpec
        ? rows.slice(this.rangeSpec[0], this.rangeSpec[1] + 1)
        : rows.slice(0, 1000);
      return { data: rows, error: null };
    }).then(onfulfilled, onrejected);
  }
}

vi.mock("@/integrations/supabase", () => ({
  supabase: { from: (table: string) => new FakeBuilder(table) },
}));

import { AdminSuspendedDriverMetricsService } from "@/core/admin/services/AdminSuspendedDriverMetricsService";
import { AdminDriverLifecycleMetricsService } from "@/core/admin/services/AdminDriverLifecycleMetricsService";
import { RIDE_STATUS } from "@/core/mobility/constants";

const pad = (n: number) => `p-${String(n).padStart(5, "0")}`;

beforeEach(() => {
  state.tables = { driver_data: [], ride_requests: [], driver_moderation_events: [] };
  state.nullTables = new Set();
  state.rawTables = new Set();
  state.failQuery = null;
  state.queryCounts = {};
});

describe("onda306 admin suspended driver metrics", () => {
  it("le alem do teto de 1000 suspensos (exaustivo)", async () => {
    const ids = Array.from({ length: 1005 }, (_, i) => pad(i));
    state.tables.driver_data = ids.map((profile_id) => ({ profile_id }));
    const metrics = await AdminSuspendedDriverMetricsService.load(ids);
    expect(metrics.size).toBe(1005);
    expect(metrics.has(pad(1004))).toBe(true);
  });

  it("payload nulo em driver_data rejeita, nao vira nenhum suspenso", async () => {
    state.nullTables.add("driver_data");
    await expect(AdminSuspendedDriverMetricsService.load([pad(1)])).rejects.toThrow();
  });

  it.each([
    ["profile_id nulo", [{ profile_id: null }]],
    ["fora do pedido", [{ profile_id: pad(99) }]],
    ["duplicado", [{ profile_id: pad(1) }, { profile_id: pad(1) }]],
  ])("linha invalida em driver_data rejeita: %s", async (_label, rows) => {
    state.tables.driver_data = rows as Row[];
    state.rawTables.add("driver_data");
    await expect(AdminSuspendedDriverMetricsService.load([pad(1)])).rejects.toThrow();
  });

  it("payload nulo em corridas rejeita, nao inventa zero", async () => {
    state.nullTables.add("ride_requests");
    await expect(AdminDriverLifecycleMetricsService.load([pad(1)])).rejects.toThrow();
  });

  it("payload nulo em suspensoes rejeita, nao inventa zero", async () => {
    state.nullTables.add("driver_moderation_events");
    await expect(AdminDriverLifecycleMetricsService.load([pad(1)])).rejects.toThrow();
  });

  it.each([
    ["status nulo", { id: "r1", driver_profile_id: pad(1), status: null }],
    ["motorista fora do pedido", { id: "r1", driver_profile_id: pad(9), status: "completed" }],
    ["sem id", { id: null, driver_profile_id: pad(1), status: "completed" }],
  ])("corrida invalida rejeita: %s", async (_label, row) => {
    state.tables.ride_requests = [row as Row];
    state.rawTables.add("ride_requests");
    await expect(AdminDriverLifecycleMetricsService.load([pad(1)])).rejects.toThrow();
  });

  it("corrida duplicada entre paginas rejeita em vez de contar dobrado", async () => {
    state.tables.ride_requests = [
      { id: "r1", driver_profile_id: pad(1), status: "completed" },
      { id: "r1", driver_profile_id: pad(1), status: "completed" },
    ];
    await expect(AdminDriverLifecycleMetricsService.load([pad(1)])).rejects.toThrow();
  });

  it("erro na segunda pagina de corridas rejeita, sem metrica parcial", async () => {
    state.tables.ride_requests = Array.from({ length: 1005 }, (_, i) => ({
      id: `r-${String(i).padStart(5, "0")}`,
      driver_profile_id: pad(1),
      status: "completed",
    }));
    state.failQuery = { table: "ride_requests", nth: 2 };
    await expect(AdminDriverLifecycleMetricsService.load([pad(1)])).rejects.toThrow();
  });

  it("contagens confirmadas: canceladas, suspensoes e vazio real", async () => {
    state.tables.driver_data = [{ profile_id: pad(1) }];
    state.tables.ride_requests = [
      { id: "r1", driver_profile_id: pad(1), status: RIDE_STATUS.CANCELLED_BY_DRIVER },
      { id: "r2", driver_profile_id: pad(1), status: "completed" },
    ];
    state.tables.driver_moderation_events = [
      { id: "e1", driver_profile_id: pad(1), action: "suspended" },
    ];
    const metrics = await AdminSuspendedDriverMetricsService.load([pad(1), pad(2)]);
    expect(metrics.get(pad(1))).toEqual({
      assignedRideCount: 2,
      driverCancelledRideCount: 1,
      driverCancellationRate: 50,
      suspensionCount: 1,
    });
    expect(metrics.has(pad(2))).toBe(false);

    state.tables.driver_data = [];
    const empty = await AdminSuspendedDriverMetricsService.load([pad(1)]);
    expect(empty.size).toBe(0);
  });
});
