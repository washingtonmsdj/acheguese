import { beforeEach, describe, expect, it, vi } from "vitest";

// Admin onda 16: a cadeia de presenca do painel realtime de
// mobilidade montava o diretorio de motoristas online sobre
// consultas unicas sem paginacao — a mesma familia das ondas
// 6/7/9/10b/11/12/13/14/15, agora no elo que as ondas 14/15
// registraram sem toque:
//
// - `AdminDriverPresenceReadService.listOnline()` fazia uma
//   unica consulta sobre `driver_availability` com
//   `.eq("is_online", true)`, sem `.range()` e sem ordem: o
//   PostgREST devolve no maximo 1000 linhas por requisicao,
//   entao alem de 1000 motoristas online simultaneos o
//   excedente nem entrava no conjunto de ids — sumia da
//   presenca antes de qualquer outra leitura.
// - `AdminDriverPresenceReadService.list(ids)` idem com
//   `.in("profile_id", ids)`: o subconjunto devolvido era
//   arbitrario alem do teto.
// - `AdminMobilityRealtimeDriverReadService.listOnlineDirectory(ids)`
//   idem sobre `driver_data`: alem de 1000 motoristas online,
//   o diretorio (nome, avatar, nota, veiculo) perdia o
//   excedente em silencio — o painel mostrava um motorista
//   online sem identidade, ou nem mostrava.
//
// O contrato novo: as tres leituras paginam com `.range()`
// (ordem estavel por `profile_id`, a chave unica das duas
// tabelas) ate esgotar o conjunto, pelo mesmo desenho das
// ondas 9/10b/11/12/13/14/15. Erro em qualquer pagina preserva
// a postura de cada metodo (os servicos lancam) — nada de
// conjunto parcial disfarcado de completo. O mapeamento do
// diretorio (display_name ?? name ?? "Motorista", defaults de
// nota/corridas) segue intacto e travado em teste.
//
// O fake emula a semantica do PostgREST sobre datasets em
// memoria por tabela — inclusive o teto padrao de 1000 linhas
// de uma consulta sem range/limit, que e o que torna o
// defeito real provavel: contra os servicos antigos, os
// testes de esgotamento falham com os numeros da janela
// truncada.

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

  eq(column: string, value: unknown) {
    this.filters.push((row) => row[column] === value);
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

import { AdminDriverPresenceReadService } from "../AdminDriverPresenceReadService";
import { AdminMobilityRealtimeDriverReadService } from "../AdminMobilityRealtimeDriverReadService";

const TS = "2026-12-10T12:00:00.000Z";

function uuid(id: number): string {
  return `00000000-0000-4000-8000-${String(id).padStart(12, "0")}`;
}

function presenceRow(id: number, overrides: Partial<Row> = {}): Row {
  return {
    profile_id: uuid(id),
    is_online: true,
    is_available: true,
    current_lat: -12.97,
    current_lng: -38.5,
    last_location_update: TS,
    last_seen_at: TS,
    active_ride_id: null,
    active_ride_mode: null,
    ...overrides,
  };
}

function directoryRow(id: number, overrides: Partial<Row> = {}): Row {
  return {
    profile_id: uuid(id),
    rating: 4.5,
    total_rides: 120,
    vehicle_model: "Honda CG 160",
    vehicle_plate: "ABC1D23",
    profiles: {
      name: `Motorista ${id}`,
      display_name: `Moto ${id}`,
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

describe("AdminMobility presenca/diretorio — esgotamento (onda 16)", () => {
  it("listOnline devolve todos os motoristas online alem do teto de 1000", async () => {
    const rows: Row[] = [];
    for (let i = 0; i < 2600; i += 1) rows.push(presenceRow(i));
    // Offline nao entra no filtro de online.
    for (let i = 2600; i < 2900; i += 1) {
      rows.push(presenceRow(i, { is_online: false }));
    }
    store.tables.set("driver_availability", rows);

    const online = await AdminDriverPresenceReadService.listOnline();

    expect(online).toHaveLength(2600);
    expect(new Set(online.map((row) => row.profile_id)).size).toBe(2600);
  });

  it("listOnline lanca quando uma pagina alem da primeira falha", async () => {
    const rows: Row[] = [];
    for (let i = 0; i < 1500; i += 1) rows.push(presenceRow(i));
    store.tables.set("driver_availability", rows);
    store.failAfterQueries = 1;

    await expect(AdminDriverPresenceReadService.listOnline()).rejects.toThrow(
      "falha simulada",
    );
  });

  it("list(ids) devolve todos os ids pedidos alem do teto de 1000", async () => {
    const rows: Row[] = [];
    const ids: string[] = [];
    for (let i = 0; i < 2600; i += 1) {
      rows.push(presenceRow(i));
      ids.push(uuid(i));
    }
    // Linhas fora do conjunto pedido nao entram.
    for (let i = 2600; i < 2700; i += 1) rows.push(presenceRow(i));
    store.tables.set("driver_availability", rows);

    const listed = await AdminDriverPresenceReadService.list(ids);

    expect(listed).toHaveLength(2600);
    expect(new Set(listed.map((row) => row.profile_id)).size).toBe(2600);
  });

  it("list(ids) lanca quando uma pagina alem da primeira falha", async () => {
    const rows: Row[] = [];
    const ids: string[] = [];
    for (let i = 0; i < 1500; i += 1) {
      rows.push(presenceRow(i));
      ids.push(uuid(i));
    }
    store.tables.set("driver_availability", rows);
    store.failAfterQueries = 1;

    await expect(AdminDriverPresenceReadService.list(ids)).rejects.toThrow(
      "falha simulada",
    );
  });

  it("listOnlineDirectory devolve todos os motoristas online alem do teto de 1000", async () => {
    const rows: Row[] = [];
    const ids: string[] = [];
    for (let i = 0; i < 2600; i += 1) {
      rows.push(directoryRow(i));
      ids.push(uuid(i));
    }
    store.tables.set("driver_data", rows);

    const directory =
      await AdminMobilityRealtimeDriverReadService.listOnlineDirectory(ids);

    expect(directory).toHaveLength(2600);
    expect(new Set(directory.map((row) => row.profile_id)).size).toBe(2600);
  });

  it("listOnlineDirectory preserva o mapeamento de identidade e defaults", async () => {
    store.tables.set("driver_data", [
      directoryRow(1),
      directoryRow(2, {
        profiles: { name: "Nome Real", display_name: null, avatar_url: "a.png" },
        rating: null,
        total_rides: null,
        vehicle_model: null,
        vehicle_plate: null,
      }),
      directoryRow(3, { profiles: null }),
      directoryRow(4, {
        profiles: [
          { name: "Primeiro", display_name: "Array", avatar_url: null },
          { name: "Segundo", display_name: "Ignorado", avatar_url: null },
        ],
      }),
    ]);

    const directory =
      await AdminMobilityRealtimeDriverReadService.listOnlineDirectory([
        uuid(1),
        uuid(2),
        uuid(3),
        uuid(4),
      ]);

    expect(directory).toHaveLength(4);
    const byId = new Map(directory.map((row) => [row.profile_id, row]));
    expect(byId.get(uuid(1))?.name).toBe("Moto 1");
    expect(byId.get(uuid(2))?.name).toBe("Nome Real");
    expect(byId.get(uuid(2))?.avatar_url).toBe("a.png");
    expect(byId.get(uuid(2))?.rating).toBe(0);
    expect(byId.get(uuid(2))?.total_rides).toBe(0);
    expect(byId.get(uuid(2))?.vehicle_model).toBeNull();
    expect(byId.get(uuid(3))?.name).toBe("Motorista");
    expect(byId.get(uuid(4))?.name).toBe("Array");
  });

  it("listOnlineDirectory lanca quando uma pagina alem da primeira falha", async () => {
    const rows: Row[] = [];
    const ids: string[] = [];
    for (let i = 0; i < 1500; i += 1) {
      rows.push(directoryRow(i));
      ids.push(uuid(i));
    }
    store.tables.set("driver_data", rows);
    store.failAfterQueries = 1;

    await expect(
      AdminMobilityRealtimeDriverReadService.listOnlineDirectory(ids),
    ).rejects.toThrow("falha simulada");
  });

  it("conjuntos vazios devolvem listas vazias sem consultar alem do necessario", async () => {
    await expect(
      AdminMobilityRealtimeDriverReadService.listOnlineDirectory([]),
    ).resolves.toEqual([]);
    expect(store.queries).toBe(0);

    await expect(AdminDriverPresenceReadService.list([])).resolves.toEqual(
      [],
    );
    expect(store.queries).toBe(0);

    await expect(AdminDriverPresenceReadService.listOnline()).resolves.toEqual(
      [],
    );
    await expect(
      AdminMobilityRealtimeDriverReadService.listOnlineDirectory([uuid(9)]),
    ).resolves.toEqual([]);
  });
});
