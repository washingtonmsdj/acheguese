import { beforeEach, describe, expect, it, vi } from "vitest";

// Onda 299B (Mobilidade-2, admin mobilidade): as leituras de lista do
// MobilityAdminQueryService nao paginavam — o teto PostgREST de 1000
// truncava stats/diretorio/posts/mapa em silencio e o parcial era
// afirmado como total; payload null sem erro virava [] e contagem null
// virava 0. O fake emula o teto de 1000 sem range.

type Row = Record<string, unknown>;
type Payload = {
  data: Row[] | null;
  error: { message: string } | null;
  count?: number | null;
};

const store = vi.hoisted(() => ({
  tables: new Map<string, Row[]>(),
  queries: 0,
  failAfterQueries: null as number | null,
  nullPayload: false,
  countValue: null as number | null,
  presence: [] as Row[],
}));

class FakeBuilder implements PromiseLike<Payload> {
  private filters: Array<(row: Row) => boolean> = [];
  private orders: Array<{ column: string; ascending: boolean }> = [];
  private rangeSpec: [number, number] | null = null;
  private headCount = false;

  constructor(private readonly table: string) {}

  select(_columns?: string, options?: { count?: string; head?: boolean }) {
    this.headCount = options?.head === true;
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
  order(column: string, options?: { ascending: boolean }) {
    this.orders.push({ column, ascending: options?.ascending !== false });
    return this;
  }
  range(from: number, to: number) {
    this.rangeSpec = [from, to];
    return this;
  }

  private execute(): Payload {
    store.queries += 1;
    if (store.failAfterQueries !== null && store.queries > store.failAfterQueries) {
      return { data: null, error: { message: "falha simulada" }, count: null };
    }
    if (store.nullPayload) return { data: null, error: null, count: null };
    const rows = (store.tables.get(this.table) ?? []).filter((row) =>
      this.filters.every((matches) => matches(row)),
    );
    if (this.headCount) {
      return { data: null, error: null, count: store.countValue ?? rows.length };
    }
    const sorted = [...rows].sort((a, b) => {
      for (const spec of this.orders) {
        const av = a[spec.column];
        const bv = b[spec.column];
        if (av === bv) continue;
        const cmp =
          typeof av === "number" && typeof bv === "number"
            ? av - bv
            : String(av ?? "") < String(bv ?? "")
              ? -1
              : 1;
        return spec.ascending ? cmp : -cmp;
      }
      return 0;
    });
    const sliced = this.rangeSpec
      ? sorted.slice(this.rangeSpec[0], this.rangeSpec[1] + 1)
      : sorted.slice(0, 1000);
    return { data: sliced.map((row) => ({ ...row })), error: null, count: null };
  }

  then<TResult1 = Payload, TResult2 = never>(
    onfulfilled?: ((value: Payload) => TResult1 | PromiseLike<TResult1>) | null,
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
vi.mock("@/core/admin/services/AdminDriverPresenceReadService", () => ({
  AdminDriverPresenceReadService: {
    listOnline: vi.fn(async () => store.presence),
  },
}));

import { MobilityAdminQueryService } from "../MobilityAdminQueryService";

const id = (i: number) => `id-${String(i).padStart(6, "0")}`;

beforeEach(() => {
  store.tables.clear();
  store.queries = 0;
  store.failAfterQueries = null;
  store.nullPayload = false;
  store.countValue = null;
  store.presence = [];
});

describe("MobilityAdminQueryService: leitura exaustiva e honesta (onda 299B)", () => {
  it("getRideStats le alem do teto de 1000 (total nao e parcial)", async () => {
    store.tables.set(
      "ride_requests",
      Array.from({ length: 2500 }, (_, i) => ({
        id: id(i),
        status: "completed",
        final_price: 10,
        actual_fare: null,
      })),
    );
    const rides = await MobilityAdminQueryService.getRideStats();
    expect(rides).toHaveLength(2500);
  });

  it("getDriversRaw e getCommunityPosts paginam com filtro/ordem estavel", async () => {
    store.tables.set(
      "driver_data",
      Array.from({ length: 1500 }, (_, i) => ({
        id: id(i),
        profile_id: `p-${i}`,
        rating: 5,
        total_rides: 1500 - i,
        is_verified: true,
        profiles: { user_id: `u-${i}` },
      })),
    );
    const drivers = await MobilityAdminQueryService.getDriversRaw();
    expect(drivers).toHaveLength(1500);
    expect(drivers[0].total_rides).toBe(1500);
    expect(drivers[1499].total_rides).toBe(1);

    store.tables.set(
      "community_ride_posts",
      Array.from({ length: 1300 }, (_, i) => ({
        id: id(i),
        author_profile_id: "p-1",
        content: "carona",
        intent: "offer",
        destination: "centro",
        moderation_status: i < 1200 ? "pending" : "approved",
        flag_count: 0,
        interested_count: 0,
        created_at: `2026-12-01T00:${String(i % 60).padStart(2, "0")}:00.000Z`,
        moderated_at: null,
        moderation_reason: null,
      })),
    );
    const pending = await MobilityAdminQueryService.getCommunityPosts("pending");
    expect(pending).toHaveLength(1200);
  });

  it("payload null sem erro lanca em vez de afirmar lista vazia", async () => {
    store.nullPayload = true;
    await expect(MobilityAdminQueryService.getPostFlags("post-1")).rejects.toThrow(
      "payload nulo",
    );
    await expect(MobilityAdminQueryService.getAllRideRatings()).rejects.toThrow(
      "payload nulo",
    );
  });

  it("erro na segunda pagina propaga (nunca parcial como total)", async () => {
    store.tables.set(
      "ride_requests",
      Array.from({ length: 1500 }, (_, i) => ({
        id: id(i),
        status: "requested",
        ride_mode: "passenger",
        driver_profile_id: null,
        passenger_profile_id: "p-1",
        updated_at: "2026-12-01T00:00:00.000Z",
        created_at: "2026-12-01T00:00:00.000Z",
      })),
    );
    store.failAfterQueries = 1;
    await expect(MobilityAdminQueryService.getActiveRidesForMap()).rejects.toThrow(
      "falha simulada",
    );
  });

  it("contagem null sem erro lanca; contagem real e devolvida", async () => {
    store.tables.set("ride_requests", [
      { id: id(1), status: "requested" },
      { id: id(2), status: "completed" },
    ]);
    await expect(MobilityAdminQueryService.countOpenRideRequests()).resolves.toBe(1);
    store.countValue = null;
    store.nullPayload = false;
    // countValue null com head = fake devolve rows.length; forca ausencia:
    store.countValue = Number.NaN;
    await expect(MobilityAdminQueryService.countOpenRideRequests()).rejects.toThrow(
      "contagem ausente",
    );
  });

  it("capabilities em lotes: so true literal habilita entrega", async () => {
    store.presence = Array.from({ length: 250 }, (_, i) => ({
      profile_id: `p-${i}`,
      is_online: true,
      is_available: true,
      last_location_update: null,
      current_lat: null,
      current_lng: null,
    }));
    store.tables.set(
      "driver_data",
      Array.from({ length: 249 }, (_, i) => ({
        id: id(i),
        profile_id: `p-${i}`,
        can_do_delivery: i === 0 ? "false" : i === 1 ? true : false,
      })),
    );
    const drivers = await MobilityAdminQueryService.getActiveDriversForMap();
    expect(drivers).toHaveLength(250);
    expect(drivers[0].can_do_delivery).toBe(false);
    expect(drivers[1].can_do_delivery).toBe(true);
    expect(drivers[249].can_do_delivery).toBe(false);
    expect(store.queries).toBe(3);
  });

  it("vazio comprovado continua lista vazia", async () => {
    await expect(MobilityAdminQueryService.getAllRideRatings()).resolves.toEqual([]);
    await expect(MobilityAdminQueryService.getCommunityPosts()).resolves.toEqual([]);
  });
});
