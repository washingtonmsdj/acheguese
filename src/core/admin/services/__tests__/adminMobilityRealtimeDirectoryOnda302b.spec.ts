import { beforeEach, describe, expect, it, vi } from "vitest";

// Onda 302B (Mobilidade-2, admin/realtime): residuo registrado nas
// 300B/301B — AdminMobilityRealtimeDriverReadService inventava
// identidade no diretorio online: payload null virava [] ("nenhum
// motorista" sem prova), nome ausente virava "Motorista", rating
// null virava nota 0 e total_rides null virava 0 corridas, sem
// validar linha alguma contra o contrato gerado. O painel realtime
// afirmava reputacao e identidade que a leitura nao provou.
//
// Contrato novo: null preservado (nome/nota nao provados), vazio
// comprovado continua [], e linha fora do contrato (payload sem
// lista, rating fora de 0-5, total_rides nulo/negativo/fracionario,
// profiles ausente apesar do !inner, duplicado, fora do conjunto
// pedido, is_verified nao-booleano nas metricas) lanca.

type Row = Record<string, unknown>;

const store = vi.hoisted(() => ({
  rows: [] as Row[],
  nullPayload: false,
  ignoreFilter: false,
}));

class FakeBuilder implements PromiseLike<{ data: Row[] | null; error: null }> {
  private wanted: Set<string> | null = null;
  private rangeSpec: [number, number] | null = null;

  select() {
    return this;
  }
  in(_column: string, values: readonly unknown[]) {
    this.wanted = new Set(values.map(String));
    return this;
  }
  order() {
    return this;
  }
  range(from: number, to: number) {
    this.rangeSpec = [from, to];
    return this;
  }
  then<TResult1 = { data: Row[] | null; error: null }, TResult2 = never>(
    onfulfilled?:
      | ((value: { data: Row[] | null; error: null }) => TResult1 | PromiseLike<TResult1>)
      | null,
    onrejected?: ((reason: unknown) => TResult2 | PromiseLike<TResult2>) | null,
  ): Promise<TResult1 | TResult2> {
    let data: Row[] | null = null;
    if (!store.nullPayload) {
      const filtered = this.wanted && !store.ignoreFilter
        ? store.rows.filter((row) => this.wanted?.has(String(row.profile_id)))
        : [...store.rows];
      data = this.rangeSpec
        ? filtered.slice(this.rangeSpec[0], this.rangeSpec[1] + 1)
        : filtered;
    }
    return Promise.resolve({ data, error: null }).then(onfulfilled, onrejected);
  }
}

vi.mock("@/integrations/supabase", () => ({
  supabase: { from: () => new FakeBuilder() },
}));

vi.mock("@/shared/utils/logger", () => ({
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() },
}));

import { AdminMobilityRealtimeDriverReadService } from "../AdminMobilityRealtimeDriverReadService";

function uuid(id: number): string {
  return `00000000-0000-4000-8000-${String(id).padStart(12, "0")}`;
}

function directoryRow(id: number, overrides: Partial<Row> = {}): Row {
  return {
    profile_id: uuid(id),
    rating: 4.5,
    total_rides: 120,
    vehicle_model: "Honda CG 160",
    vehicle_plate: "ABC1D23",
    profiles: { name: `Motorista ${id}`, display_name: `Moto ${id}`, avatar_url: null },
    ...overrides,
  };
}

beforeEach(() => {
  store.rows = [];
  store.nullPayload = false;
  store.ignoreFilter = false;
});

describe("AdminMobilityRealtimeDriverReadService (onda 302B)", () => {
  it("preserva nome/nota nao provados como null, sem inventar", async () => {
    store.rows = [
      directoryRow(1, {
        rating: null,
        profiles: { name: null, display_name: "  ", avatar_url: null },
      }),
      directoryRow(2, { rating: 0 }),
    ];

    const directory =
      await AdminMobilityRealtimeDriverReadService.listOnlineDirectory([
        uuid(1),
        uuid(2),
      ]);

    expect(directory[0].name).toBeNull();
    expect(directory[0].rating).toBeNull();
    expect(directory[0].total_rides).toBe(120);
    expect(directory[1].rating).toBeNull();
    expect(directory[1].name).toBe("Moto 2");
  });

  it("vazio comprovado continua [] e payload null lanca", async () => {
    await expect(
      AdminMobilityRealtimeDriverReadService.listOnlineDirectory([uuid(9)]),
    ).resolves.toEqual([]);

    store.nullPayload = true;
    await expect(
      AdminMobilityRealtimeDriverReadService.listOnlineDirectory([uuid(1)]),
    ).rejects.toThrow(/fora do contrato/);
    await expect(
      AdminMobilityRealtimeDriverReadService.listMetricRows(),
    ).rejects.toThrow(/fora do contrato/);
  });

  it.each([
    ["rating acima do dominio", { rating: 99 }],
    ["rating negativo", { rating: -1 }],
    ["rating NaN", { rating: Number.NaN }],
    ["rating string", { rating: "4.5" }],
    ["total_rides nulo", { total_rides: null }],
    ["total_rides negativo", { total_rides: -3 }],
    ["total_rides fracionario", { total_rides: 1.5 }],
    ["profiles ausente apesar do !inner", { profiles: null }],
    [
      "profiles multiplo",
      {
        profiles: [
          { name: "A", display_name: null, avatar_url: null },
          { name: "B", display_name: null, avatar_url: null },
        ],
      },
    ],
    ["nome nao-string", { profiles: { name: 42, display_name: null, avatar_url: null } }],
    ["profile_id vazio", { profile_id: "" }],
  ])("linha fora do contrato lanca: %s", async (_label, overrides) => {
    store.rows = [directoryRow(1, overrides as Partial<Row>)];
    // Linha com profile_id vazio nao passaria pelo .in() real; o fake
    // ignora o filtro para provar a validacao da linha devolvida.
    if (overrides.profile_id === "") store.ignoreFilter = true;
    await expect(
      AdminMobilityRealtimeDriverReadService.listOnlineDirectory([uuid(1)]),
    ).rejects.toThrow(/fora do contrato/);
  });

  it("duplicado e fora do conjunto pedido lancam", async () => {
    store.rows = [directoryRow(1), directoryRow(1)];
    await expect(
      AdminMobilityRealtimeDriverReadService.listOnlineDirectory([uuid(1)]),
    ).rejects.toThrow(/duplicado/);

    store.rows = [directoryRow(2)];
    store.ignoreFilter = true;
    await expect(
      AdminMobilityRealtimeDriverReadService.listOnlineDirectory([uuid(1)]),
    ).rejects.toThrow(/fora do conjunto/);

    await expect(
      AdminMobilityRealtimeDriverReadService.listOnlineDirectory(["  "]),
    ).rejects.toThrow(/fora do contrato/);
  });

  it("metricas: rating null/0 vira null e is_verified nao-booleano lanca", async () => {
    store.rows = [
      { rating: null, is_verified: true },
      { rating: 0, is_verified: false },
      { rating: 5, is_verified: true },
    ];
    await expect(
      AdminMobilityRealtimeDriverReadService.listMetricRows(),
    ).resolves.toEqual([
      { rating: null, is_verified: true },
      { rating: null, is_verified: false },
      { rating: 5, is_verified: true },
    ]);

    store.rows = [{ rating: 4, is_verified: "true" }];
    await expect(
      AdminMobilityRealtimeDriverReadService.listMetricRows(),
    ).rejects.toThrow(/is_verified/);

    store.rows = [{ rating: 99, is_verified: true }];
    await expect(
      AdminMobilityRealtimeDriverReadService.listMetricRows(),
    ).rejects.toThrow(/rating/);
  });
});
