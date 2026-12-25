import { beforeEach, describe, expect, it, vi } from "vitest";

// Onda 300B mobilidade-2 (residuo 299B): a presenca admin paginava,
// mas `data ?? []` transformava payload nulo sem erro em "nenhum
// motorista" e linhas malformadas passavam sem validacao; e
// `mapDriverProfile` descartava motorista sem profile_id e
// inventava `user_id: ""`/rating 0/total 0/is_verified false.
// Contrato novo: erro != vazio, linha malformada lanca (nunca
// descarte/invencao silenciosos) e `rating: null` (sem avaliacao)
// e preservado como null.

type Row = Record<string, unknown>;

const store = vi.hoisted(() => ({
  tables: new Map<string, Row[] | null>(),
  queries: 0,
  ignoreFilters: false,
}));

class FakeBuilder implements PromiseLike<{ data: Row[] | null; error: null }> {
  private filters: Array<(row: Row) => boolean> = [];
  private rangeSpec: [number, number] | null = null;

  constructor(private readonly table: string) {}

  select() {
    return this;
  }
  eq(column: string, value: unknown) {
    this.filters.push((row) => row[column] === value);
    return this;
  }
  in(column: string, values: readonly unknown[]) {
    const wanted = new Set(values.map(String));
    this.filters.push((row) => wanted.has(String(row[column])));
    return this;
  }
  order() {
    return this;
  }
  range(from: number, to: number) {
    this.rangeSpec = [from, to];
    return this;
  }

  private execute() {
    store.queries += 1;
    const rows = store.tables.get(this.table);
    if (rows === null || rows === undefined) {
      return { data: null, error: null };
    }
    const filtered = store.ignoreFilters
      ? [...rows]
      : rows.filter((row) => this.filters.every((matches) => matches(row)));
    const sliced = this.rangeSpec
      ? filtered.slice(this.rangeSpec[0], this.rangeSpec[1] + 1)
      : filtered;
    return { data: sliced.map((row) => ({ ...row })), error: null };
  }

  then<TResult1, TResult2 = never>(
    onfulfilled?:
      | ((value: { data: Row[] | null; error: null }) => TResult1 | PromiseLike<TResult1>)
      | null,
    onrejected?: ((reason: unknown) => TResult2 | PromiseLike<TResult2>) | null,
  ): Promise<TResult1 | TResult2> {
    return Promise.resolve(this.execute()).then(onfulfilled, onrejected);
  }
}

vi.mock("@/integrations/supabase", () => ({
  supabase: { from: (table: string) => new FakeBuilder(table) },
}));

vi.mock("@/shared/utils/logger", () => ({
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() },
}));

import { AdminDriverPresenceReadService } from "../AdminDriverPresenceReadService";
import { MobilityAdminQueryService } from "../MobilityAdminQueryService";

const TS = "2026-12-10T12:00:00.000Z";
const PID = "00000000-0000-4000-8000-000000000001";
const PID2 = "00000000-0000-4000-8000-000000000002";

function presenceRow(overrides: Row = {}): Row {
  return {
    profile_id: PID,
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

function driverRow(overrides: Row = {}): Row {
  return {
    id: "driver-1",
    profile_id: PID,
    rating: 4.5,
    total_rides: 120,
    is_verified: true,
    profiles: { user_id: "user-1" },
    ...overrides,
  };
}

beforeEach(() => {
  store.tables = new Map();
  store.queries = 0;
  store.ignoreFilters = false;
});

describe("AdminDriverPresenceReadService — erro != vazio (onda 300B)", () => {
  it("payload nulo sem erro lanca em listOnline e list (nao e 'sem motoristas')", async () => {
    store.tables.set("driver_availability", null);
    await expect(AdminDriverPresenceReadService.listOnline()).rejects.toThrow(
      "payload sem lista",
    );
    await expect(AdminDriverPresenceReadService.list([PID])).rejects.toThrow(
      "payload sem lista",
    );
  });

  it("vazio comprovado continua [] e linha valida preserva nulos", async () => {
    store.tables.set("driver_availability", []);
    await expect(AdminDriverPresenceReadService.listOnline()).resolves.toEqual([]);

    store.tables.set("driver_availability", [
      presenceRow({ current_lat: null, current_lng: null, last_seen_at: null }),
    ]);
    const rows = await AdminDriverPresenceReadService.listOnline();
    expect(rows).toHaveLength(1);
    expect(rows[0].current_lat).toBeNull();
    expect(rows[0].active_ride_id).toBeNull();
  });

  it.each([
    ["is_online string", { is_online: "true" }],
    ["is_available nulo", { is_available: null }],
    ["profile_id vazio", { profile_id: "" }],
    ["lat fora do dominio", { current_lat: 999 }],
    ["coordenada parcial", { current_lng: null }],
    ["timestamp invalido", { last_seen_at: "ontem" }],
    ["active_ride_id vazio", { active_ride_id: "" }],
  ])("linha malformada (%s) lanca em vez de descartar/inventar", async (_label, overrides) => {
    store.tables.set("driver_availability", [presenceRow(overrides)]);
    store.ignoreFilters = true;
    await expect(AdminDriverPresenceReadService.listOnline()).rejects.toThrow(
      "malformada",
    );
  });

  it("profile_id duplicado e linha offline em listOnline lancam", async () => {
    store.tables.set("driver_availability", [presenceRow(), presenceRow()]);
    await expect(AdminDriverPresenceReadService.listOnline()).rejects.toThrow(
      "duplicado",
    );

    store.tables.set("driver_availability", [
      presenceRow({ profile_id: PID2, is_online: false }),
    ]);
    store.ignoreFilters = true;
    await expect(AdminDriverPresenceReadService.listOnline()).rejects.toThrow(
      "offline em leitura de online",
    );
  });

  it("linha fora do conjunto pedido e id pedido invalido lancam", async () => {
    store.tables.set("driver_availability", [presenceRow({ profile_id: PID2 })]);
    store.ignoreFilters = true;
    await expect(AdminDriverPresenceReadService.list([PID])).rejects.toThrow(
      "fora do conjunto pedido",
    );

    store.queries = 0;
    await expect(AdminDriverPresenceReadService.list([""])).rejects.toThrow(
      "id invalido",
    );
    expect(store.queries).toBe(0);
  });
});

describe("MobilityAdminQueryService.getDriversRaw — identidade honesta (onda 300B)", () => {
  it("preserva user_id real e rating null como sem avaliacao (nunca 0)", async () => {
    store.tables.set("driver_data", [driverRow({ rating: null })]);
    const drivers = await MobilityAdminQueryService.getDriversRaw();
    expect(drivers).toEqual([
      {
        id: "driver-1",
        profile_id: PID,
        user_id: "user-1",
        rating: null,
        total_rides: 120,
        is_verified: true,
      },
    ]);
  });

  it.each([
    ["sem profile_id (antes descartava)", { profile_id: null }],
    ["sem user_id no join (antes inventava '')", { profiles: { user_id: null } }],
    ["sem join profiles", { profiles: null }],
    ["rating fora do dominio", { rating: 6 }],
    ["rating string", { rating: "5" }],
    ["total_rides nulo (antes 0)", { total_rides: null }],
    ["is_verified nulo (antes false)", { is_verified: null }],
  ])("linha malformada (%s) lanca", async (_label, overrides) => {
    store.tables.set("driver_data", [driverRow(overrides)]);
    await expect(MobilityAdminQueryService.getDriversRaw()).rejects.toThrow(
      "malformado",
    );
  });
});
