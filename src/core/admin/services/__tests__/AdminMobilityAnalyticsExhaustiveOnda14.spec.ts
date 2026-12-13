import { beforeEach, describe, expect, it, vi } from "vitest";

// Admin onda 14: a pagina de analytics de mobilidade montava todos
// os numeros (contagens da janela, receita, taxas, dados diarios,
// ranking de motoristas, total/verificados de motoristas e a
// avaliacao media geral) sobre consultas unicas sem paginacao —
// a mesma familia das ondas 6/7/9/10b/11/12/13, agora na
// superficie de analytics:
//
// - `AdminMobilityAnalyticsReadService.listWindowRides(inicio)`
//   fazia uma unica consulta com o filtro OR da janela, sem
//   `.range()` e sem ordem: o PostgREST devolve no maximo 1000
//   linhas por requisicao, entao qualquer janela com mais de
//   1000 corridas era calculada sobre um subconjunto arbitrario
//   (sem ORDER BY) — contagens, receita concluida, taxas e o
//   grafico diario mentiam em silencio.
// - `AdminMobilityAnalyticsDriverReadService.listMetricRows()`
//   idem sobre TODOS os `driver_data`: total de motoristas,
//   verificados e a taxa de verificacao sobre a janela de 1000.
// - `listDirectory(ids)` idem com `.in(...)`: o ranking da
//   janela podia pedir mais de 1000 motoristas e o excedente
//   sumia do ranking sem aviso.
// - `MobilityAdminQueryService.getAllRideRatings()` idem sobre
//   TODOS os `ride_ratings`: a "Avaliacao media geral" era a
//   media de um subconjunto arbitrario de ate 1000 avaliacoes.
//
// O contrato novo: as quatro leituras paginam com `.range()`
// (ordem estavel por chave unica) ate esgotar o conjunto, pelo
// mesmo desenho das ondas 9/10b/11/12/13. Erro em qualquer
// pagina preserva a postura de cada metodo (os tres servicos
// lancam) — nada de numero parcial disfarcado de total.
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

  or(filter: string) {
    // Emula `col.gte.valor,col2.gte.valor,...` (OR de gte).
    const clauses = filter.split(",").map((part) => {
      const match = /^([a-z_]+)\.gte\.(.+)$/.exec(part.trim());
      if (!match) throw new Error(`clausula or nao suportada: ${part}`);
      return { column: match[1], value: match[2] };
    });
    this.filters.push((row) =>
      clauses.some(
        (clause) => String(row[clause.column] ?? "") >= clause.value,
      ),
    );
    return this;
  }

  in(column: string, values: readonly unknown[]) {
    const wanted = new Set(values.map((value) => String(value)));
    this.filters.push((row) => wanted.has(String(row[column])));
    return this;
  }

  eq(column: string, value: unknown) {
    this.filters.push((row) => row[column] === value);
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

import { AdminMobilityAnalyticsReadService } from "../AdminMobilityAnalyticsReadService";
import { AdminMobilityAnalyticsDriverReadService } from "../AdminMobilityAnalyticsDriverReadService";
import { MobilityAdminQueryService } from "../MobilityAdminQueryService";

const START_ISO = "2026-12-01T00:00:00.000Z";
const IN_WINDOW = "2026-12-10T12:00:00.000Z";
const BEFORE_WINDOW = "2026-11-01T12:00:00.000Z";

function uuid(id: number): string {
  return `00000000-0000-4000-8000-${String(id).padStart(12, "0")}`;
}

function windowRide(id: number, overrides: Partial<Row> = {}): Row {
  return {
    id: uuid(id),
    status: "completed",
    created_at: IN_WINDOW,
    updated_at: IN_WINDOW,
    completed_at: IN_WINDOW,
    cancelled_at: null,
    final_price: 20,
    actual_fare: 20,
    driver_profile_id: uuid(900000 + id),
    ...overrides,
  };
}

function driverRow(id: number, overrides: Partial<Row> = {}): Row {
  return {
    profile_id: uuid(id),
    is_verified: id % 2 === 0,
    profiles: {
      name: `Motorista ${id}`,
      display_name: `Motorista ${id}`,
      avatar_url: null,
    },
    ...overrides,
  };
}

beforeEach(() => {
  store.tables = new Map();
  store.queries = 0;
  store.failAfterQueries = null;
});

describe("AdminMobilityAnalytics — esgotamento (onda 14)", () => {
  it("listWindowRides devolve a janela inteira alem do teto de 1000", async () => {
    const rows: Row[] = [];
    for (let i = 0; i < 2600; i += 1) rows.push(windowRide(i));
    // Fora da janela (os quatro relogios antes do inicio): nao entra.
    for (let i = 2600; i < 2650; i += 1) {
      rows.push(
        windowRide(i, {
          created_at: BEFORE_WINDOW,
          updated_at: BEFORE_WINDOW,
          completed_at: BEFORE_WINDOW,
          cancelled_at: BEFORE_WINDOW,
        }),
      );
    }
    store.tables.set("ride_requests", rows);

    const rides = await AdminMobilityAnalyticsReadService.listWindowRides(
      START_ISO,
    );

    expect(rides).toHaveLength(2600);
    expect(new Set(rides.map((ride) => ride.driver_profile_id)).size).toBe(
      2600,
    );
  });

  it("listWindowRides preserva o saneamento de fare na fronteira", async () => {
    store.tables.set("ride_requests", [
      windowRide(1, { final_price: "abc", actual_fare: -5 }),
      windowRide(2, { final_price: 33.5, actual_fare: 30 }),
    ]);

    const rides = await AdminMobilityAnalyticsReadService.listWindowRides(
      START_ISO,
    );

    expect(rides).toHaveLength(2);
    expect(rides[0].final_price).toBeNull();
    expect(rides[0].actual_fare).toBeNull();
    expect(rides[1].final_price).toBe(33.5);
  });

  it("listWindowRides lanca quando uma pagina alem da primeira falha", async () => {
    const rows: Row[] = [];
    for (let i = 0; i < 1500; i += 1) rows.push(windowRide(i));
    store.tables.set("ride_requests", rows);
    store.failAfterQueries = 1;

    await expect(
      AdminMobilityAnalyticsReadService.listWindowRides(START_ISO),
    ).rejects.toThrow("falha simulada");
  });

  it("listMetricRows devolve todos os motoristas alem do teto de 1000", async () => {
    const rows: Row[] = [];
    for (let i = 0; i < 2600; i += 1) rows.push(driverRow(i));
    store.tables.set("driver_data", rows);

    const metrics =
      await AdminMobilityAnalyticsDriverReadService.listMetricRows();

    expect(metrics).toHaveLength(2600);
    expect(metrics.filter((row) => row.is_verified)).toHaveLength(1300);
  });

  it("listDirectory devolve o diretorio inteiro alem do teto de 1000", async () => {
    const rows: Row[] = [];
    const ids: string[] = [];
    for (let i = 0; i < 1500; i += 1) {
      rows.push(driverRow(i));
      ids.push(uuid(i));
    }
    store.tables.set("driver_data", rows);

    const directory =
      await AdminMobilityAnalyticsDriverReadService.listDirectory(ids);

    expect(directory).toHaveLength(1500);
    expect(directory[0].name).toBe("Motorista 0");
  });

  it("listDirectory com lista vazia nao consulta o banco", async () => {
    const directory =
      await AdminMobilityAnalyticsDriverReadService.listDirectory([]);
    expect(directory).toEqual([]);
    expect(store.queries).toBe(0);
  });

  it("getAllRideRatings devolve todas as avaliacoes alem do teto de 1000", async () => {
    const rows: Row[] = [];
    for (let i = 0; i < 2600; i += 1) {
      rows.push({ id: uuid(i), rating: i % 2 === 0 ? 5 : 3 });
    }
    store.tables.set("ride_ratings", rows);

    const ratings = await MobilityAdminQueryService.getAllRideRatings();

    expect(ratings).toHaveLength(2600);
    const average =
      ratings.reduce((sum, row) => sum + row.rating, 0) / ratings.length;
    expect(average).toBe(4);
  });

  it("getAllRideRatings lanca quando uma pagina alem da primeira falha", async () => {
    const rows: Row[] = [];
    for (let i = 0; i < 1500; i += 1) rows.push({ id: uuid(i), rating: 5 });
    store.tables.set("ride_ratings", rows);
    store.failAfterQueries = 1;

    await expect(
      MobilityAdminQueryService.getAllRideRatings(),
    ).rejects.toThrow("falha simulada");
  });

  it("conjuntos vazios devolvem listas vazias", async () => {
    await expect(
      AdminMobilityAnalyticsReadService.listWindowRides(START_ISO),
    ).resolves.toEqual([]);
    await expect(
      AdminMobilityAnalyticsDriverReadService.listMetricRows(),
    ).resolves.toEqual([]);
    await expect(
      MobilityAdminQueryService.getAllRideRatings(),
    ).resolves.toEqual([]);
  });
});
