import { beforeEach, describe, expect, it, vi } from "vitest";

// Admin onda 15: os leitores de tempo real de mobilidade
// montavam os numeros do painel (metricas de todos os tempos,
// corridas abertas e metricas de motoristas) sobre consultas
// unicas sem paginacao — a mesma familia das ondas
// 6/7/9/10b/11/12/13/14, agora na superficie realtime:
//
// - `AdminMobilityRealtimeRideReadService.listMetricRows()`
//   fazia uma unica consulta sobre TODOS os `ride_requests`,
//   sem filtro, sem `.range()` e sem ordem: o PostgREST devolve
//   no maximo 1000 linhas por requisicao, entao as metricas de
//   todos os tempos (contagens, receita, tempos medios) eram
//   calculadas sobre um subconjunto arbitrario de ate 1000
//   corridas — e o historico so cresce.
// - `listOpenRideRows()` idem com `.in(status abertos)`: alem
//   de 1000 corridas abertas, o excedente sumia do painel em
//   silencio — justamente as corridas que precisam de atencao
//   operacional.
// - `AdminMobilityRealtimeDriverReadService.listMetricRows()`
//   idem sobre TODOS os `driver_data`: total de motoristas,
//   verificados e nota media sobre a janela silenciosa.
//
// O contrato novo: as tres leituras paginam com `.range()`
// (ordem estavel por chave unica) ate esgotar o conjunto, pelo
// mesmo desenho das ondas 9/10b/11/12/13/14. Erro em qualquer
// pagina preserva a postura de cada metodo (os dois servicos
// lancam) — nada de numero parcial disfarcado de total. O
// saneamento de fare na fronteira (SSOT fareMoney) segue
// intacto e travado em teste.
//
// O fake emula a semantica do PostgREST sobre datasets em
// memoria por tabela — inclusive o teto padrao de 1000 linhas
// de uma consulta sem range/limit, que e o que torna o defeito
// real provavel: contra os servicos antigos, os testes de
// esgotamento falham com os numeros da janela truncada.

type Row = Record<string, unknown>;

type QueryPayload = {
  data: Row[] | null;
  error: { message?: string | null } | null;
  count?: number | null;
};

const POSTGREST_DEFAULT_MAX_ROWS = 1000;

const store = vi.hoisted(() => ({
  tables: new Map<string, Row[]>(),
  queries: 0,
  failAfterQueries: null as number | null,
}));

class FakeBuilder implements PromiseLike<QueryPayload> {
  private filters: Array<(row: Row) => boolean> = [];
  private orders: Array<{ column: string; ascending: boolean }> = [];
  private rangeSpec: [number, number] | null = null;
  private columns = "*";

  constructor(private readonly table: string) {}

  select(columns?: string) {
    this.columns = columns ?? "*";
    return this;
  }

  in(column: string, values: readonly unknown[]) {
    const wanted = new Set(values.map((value) => String(value)));
    this.filters.push((row) => wanted.has(String(row[column])));
    return this;
  }

  order(column: string, options?: { ascending: boolean }) {
    this.orders.push({ column, ascending: options?.ascending !== false });
    return this;
  }

  range(from: number, to: number) {
    this.rangeSpec = [from, to];
    return this;
  }

  private execute(): QueryPayload {
    store.queries += 1;
    if (
      store.failAfterQueries !== null &&
      store.queries > store.failAfterQueries
    ) {
      return { data: null, error: { message: "falha simulada" }, count: null };
    }

    const rows = store.tables.get(this.table) ?? [];
    const filtered = rows.filter((row) =>
      this.filters.every((matches) => matches(row)),
    );

    const sorted = [...filtered].sort((a, b) => {
      for (const spec of this.orders) {
        const av = a[spec.column];
        const bv = b[spec.column];
        if (av === bv) continue;
        const cmp = String(av ?? "") < String(bv ?? "") ? -1 : 1;
        return spec.ascending ? cmp : -cmp;
      }
      return 0;
    });

    let sliced: Row[];
    if (this.rangeSpec) {
      sliced = sorted.slice(this.rangeSpec[0], this.rangeSpec[1] + 1);
    } else {
      // Sem range/limit, o PostgREST aplica o teto padrao da
      // requisicao: e este corte que os servicos antigos
      // sofriam em silencio.
      sliced = sorted.slice(0, POSTGREST_DEFAULT_MAX_ROWS);
    }

    const projected = sliced.map((row) => {
      const columns = this.columns.trim();
      if (columns === "*" || columns.includes("(")) return { ...row };
      const out: Row = {};
      for (const column of columns.split(",").map((c) => c.trim())) {
        out[column] = row[column] ?? null;
      }
      return out;
    });

    return { data: projected, error: null, count: null };
  }

  then<TResult1 = QueryPayload, TResult2 = never>(
    onfulfilled?:
      | ((value: QueryPayload) => TResult1 | PromiseLike<TResult1>)
      | null,
    onrejected?:
      | ((reason: unknown) => TResult2 | PromiseLike<TResult2>)
      | null,
  ): Promise<TResult1 | TResult2> {
    return Promise.resolve(this.execute()).then(onfulfilled, onrejected);
  }
}

vi.mock("@/integrations/supabase", () => ({
  supabase: {
    from: (table: string) => new FakeBuilder(table),
  },
}));

vi.mock("@/shared/utils/logger", () => ({
  logger: {
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
    debug: vi.fn(),
  },
}));

import { AdminMobilityRealtimeRideReadService } from "../AdminMobilityRealtimeRideReadService";
import { AdminMobilityRealtimeDriverReadService } from "../AdminMobilityRealtimeDriverReadService";

const TS = "2026-12-10T12:00:00.000Z";

function uuid(id: number): string {
  return `00000000-0000-4000-8000-${String(id).padStart(12, "0")}`;
}

function metricRide(id: number, overrides: Partial<Row> = {}): Row {
  return {
    id: uuid(id),
    status: "completed",
    created_at: TS,
    updated_at: TS,
    completed_at: TS,
    cancelled_at: null,
    final_price: 20,
    actual_fare: 20,
    driver_assigned_at: TS,
    driver_accepted_at: TS,
    ...overrides,
  };
}

function openRide(id: number, overrides: Partial<Row> = {}): Row {
  return {
    id: uuid(id),
    status: "pending",
    passenger_profile_id: uuid(500000 + id),
    driver_profile_id: null,
    origin: "Origem",
    destination: "Destino",
    created_at: TS,
    final_price: 25,
    suggested_price: 25,
    ...overrides,
  };
}

function driverMetricRow(id: number, overrides: Partial<Row> = {}): Row {
  return {
    profile_id: uuid(id),
    rating: 4.5,
    is_verified: id % 2 === 0,
    ...overrides,
  };
}

beforeEach(() => {
  store.tables = new Map();
  store.queries = 0;
  store.failAfterQueries = null;
});

describe("AdminMobilityRealtime — esgotamento (onda 15)", () => {
  it("listMetricRows devolve todo o historico de corridas alem do teto de 1000", async () => {
    const rows: Row[] = [];
    for (let i = 0; i < 2600; i += 1) rows.push(metricRide(i));
    store.tables.set("ride_requests", rows);

    const metrics = await AdminMobilityRealtimeRideReadService.listMetricRows();

    expect(metrics).toHaveLength(2600);
  });

  it("listMetricRows preserva o saneamento de fare na fronteira", async () => {
    store.tables.set("ride_requests", [
      metricRide(1, { final_price: "abc", actual_fare: -5 }),
      metricRide(2, { final_price: 33.5, actual_fare: 30 }),
    ]);

    const metrics = await AdminMobilityRealtimeRideReadService.listMetricRows();

    expect(metrics).toHaveLength(2);
    expect(metrics[0].final_price).toBeNull();
    expect(metrics[0].actual_fare).toBeNull();
    expect(metrics[1].final_price).toBe(33.5);
  });

  it("listMetricRows lanca quando uma pagina alem da primeira falha", async () => {
    const rows: Row[] = [];
    for (let i = 0; i < 1500; i += 1) rows.push(metricRide(i));
    store.tables.set("ride_requests", rows);
    store.failAfterQueries = 1;

    await expect(
      AdminMobilityRealtimeRideReadService.listMetricRows(),
    ).rejects.toThrow("falha simulada");
  });

  it("listOpenRideRows devolve todas as corridas abertas alem do teto de 1000", async () => {
    const rows: Row[] = [];
    for (let i = 0; i < 1500; i += 1) rows.push(openRide(i));
    // Fechadas nao entram no filtro de status abertos.
    for (let i = 1500; i < 1800; i += 1) {
      rows.push(openRide(i, { status: "completed" }));
    }
    store.tables.set("ride_requests", rows);

    const open = await AdminMobilityRealtimeRideReadService.listOpenRideRows();

    expect(open).toHaveLength(1500);
    expect(new Set(open.map((ride) => ride.id)).size).toBe(1500);
  });

  it("listOpenRideRows preserva o saneamento de fare na fronteira", async () => {
    store.tables.set("ride_requests", [
      openRide(1, { final_price: "abc", suggested_price: -3 }),
      openRide(2, { final_price: 40, suggested_price: 38 }),
    ]);

    const open = await AdminMobilityRealtimeRideReadService.listOpenRideRows();

    expect(open).toHaveLength(2);
    expect(open[0].final_price).toBeNull();
    expect(open[0].suggested_price).toBeNull();
    expect(open[1].suggested_price).toBe(38);
  });

  it("listOpenRideRows lanca quando uma pagina alem da primeira falha", async () => {
    const rows: Row[] = [];
    for (let i = 0; i < 1500; i += 1) rows.push(openRide(i));
    store.tables.set("ride_requests", rows);
    store.failAfterQueries = 1;

    await expect(
      AdminMobilityRealtimeRideReadService.listOpenRideRows(),
    ).rejects.toThrow("falha simulada");
  });

  it("driver listMetricRows devolve todos os motoristas alem do teto de 1000", async () => {
    const rows: Row[] = [];
    for (let i = 0; i < 2600; i += 1) rows.push(driverMetricRow(i));
    store.tables.set("driver_data", rows);

    const metrics =
      await AdminMobilityRealtimeDriverReadService.listMetricRows();

    expect(metrics).toHaveLength(2600);
    expect(metrics.filter((row) => row.is_verified)).toHaveLength(1300);
  });

  it("driver listMetricRows lanca quando uma pagina alem da primeira falha", async () => {
    const rows: Row[] = [];
    for (let i = 0; i < 1500; i += 1) rows.push(driverMetricRow(i));
    store.tables.set("driver_data", rows);
    store.failAfterQueries = 1;

    await expect(
      AdminMobilityRealtimeDriverReadService.listMetricRows(),
    ).rejects.toThrow("falha simulada");
  });

  it("conjuntos vazios devolvem listas vazias", async () => {
    await expect(
      AdminMobilityRealtimeRideReadService.listMetricRows(),
    ).resolves.toEqual([]);
    await expect(
      AdminMobilityRealtimeRideReadService.listOpenRideRows(),
    ).resolves.toEqual([]);
    await expect(
      AdminMobilityRealtimeDriverReadService.listMetricRows(),
    ).resolves.toEqual([]);
  });
});
