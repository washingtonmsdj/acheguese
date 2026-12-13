import { beforeEach, describe, expect, it, vi } from "vitest";

// Admin onda 21: a mesma familia de teto silencioso das ondas
// 6/7/9/10b/11-20, agora em tres superficies que nenhuma onda
// admin tinha auditado — Fraude, Moderacao de Motoristas /
// Operacoes Motoboy e o runtime de Mobilidade:
//
// - `AdminMotoboyReadService.listStatsRows()` fazia um unico
//   `.select("status, created_at, driver_profile_id")` sem
//   range, sem ordem e sem limite declarado: o PostgREST
//   devolve no maximo 1000 linhas por requisicao, entao os
//   cartoes da tela AdminMotoboyOperations (total, pendentes,
//   ativas, concluidas, falhas, canceladas e a taxa de falha,
//   todos derivados de `rows.length` e filtros sobre as linhas)
//   eram calculados sobre uma janela silenciosa de ate 1000
//   entregas motoboy.
// - `getDriverProfiles()` (MobilityServiceDriverQueries, atras
//   de `AdminMobilityRuntimeService.getDriverProfiles`, com
//   consumidor vivo em `useDriverManagement`) idem: consulta
//   unica ordenada mas sem range — o diretorio de motoristas
//   do admin perdia em silencio todo motorista alem do 1000o.
// - `DriverModerationEventsService.listLatestDecisionsByDriverProfiles`
//   (atras de `AdminDriverModerationService.getModerationRows`)
//   lia as decisoes `approved`/`rejected` dos motoristas pedidos
//   numa consulta unica sem range e tomava a primeira ocorrencia
//   por motorista como a decisao vigente: alem de 1000 eventos
//   combinados, a decisao vigente de um motorista cuja ultima
//   decisao e antiga caia fora da janela e o painel mostrava
//   "sem decisao" (null) em vez da decisao real.
//
// O contrato novo: as tres leituras paginam com `.range()`
// (ordem estavel com desempate) ate esgotar o conjunto filtrado,
// pelo mesmo desenho das ondas 9/10b/11/16/18/19. Erro em
// qualquer pagina preserva a postura de erro de cada metodo
// (listStatsRows e listLatestDecisions lancam;
// getDriverProfiles devolve `{ data: [], error }`) — nada de
// numero/lista parcial disfarcado de completo.
//
// Auditados e LIMPOS na mesma passagem (travados abaixo):
// `AdminFraudService.getStats` (count exato com `head` nas tres
// contagens), `getAlerts(50)` (limite declarado do contrato —
// o painel passa 50 explicitamente) e `getRideSummaries`
// (leitura pelos ids dos alertas exibidos, conjunto limitado
// pelo proprio chamador); `AdminVagasRuntimeService` e so o
// re-export de `AdminVagasService`, esgotado na onda 18;
// `SiteSettingsService` le via broker RPC de configuracoes
// (conjunto fixo de chaves, sem leitura de conjunto no cliente).
//
// O fake emula a semantica do PostgREST por tabela sobre
// datasets em memoria — inclusive o teto padrao de 1000 linhas
// de uma consulta sem range/limit, que e o que torna os
// defeitos reais provaveis: contra os servicos antigos, os
// testes de esgotamento falham com os numeros da janela.

type Row = Record<string, unknown>;

type QueryPayload = {
  data: Row[] | null;
  error: { message?: string | null } | null;
  count?: number | null;
};

const POSTGREST_DEFAULT_MAX_ROWS = 1000;

type TableState = {
  rows: Row[];
  queries: number;
  failAfterQueries: number | null;
};

const tables = vi.hoisted(() => ({
  states: new Map<string, TableState>(),
}));

function tableState(table: string): TableState {
  let state = tables.states.get(table);
  if (!state) {
    state = { rows: [], queries: 0, failAfterQueries: null };
    tables.states.set(table, state);
  }
  return state;
}

class FakeBuilder implements PromiseLike<QueryPayload> {
  private filters: Array<(row: Row) => boolean> = [];
  private orders: Array<{ column: string; ascending: boolean }> = [];
  private rangeSpec: [number, number] | null = null;
  private limitValue: number | null = null;
  private columns = "*";
  private countExact = false;
  private headOnly = false;

  constructor(private readonly table: string) {}

  select(columns?: string, options?: { count?: string; head?: boolean }) {
    this.columns = columns ?? "*";
    this.countExact = options?.count === "exact";
    this.headOnly = options?.head === true;
    return this;
  }

  update(_values: Record<string, unknown>) {
    return this;
  }

  eq(column: string, value: unknown) {
    this.filters.push((row) => row[column] === value);
    return this;
  }

  neq(column: string, value: unknown) {
    this.filters.push((row) => row[column] !== value);
    return this;
  }

  in(column: string, values: readonly unknown[]) {
    this.filters.push((row) => values.includes(row[column]));
    return this;
  }

  gte(column: string, value: unknown) {
    this.filters.push((row) => String(row[column] ?? "") >= String(value));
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

  limit(value: number) {
    this.limitValue = value;
    return this;
  }

  private execute(): QueryPayload {
    const state = tableState(this.table);
    state.queries += 1;
    if (
      state.failAfterQueries !== null &&
      state.queries > state.failAfterQueries
    ) {
      return { data: null, error: { message: "falha simulada" }, count: null };
    }

    const filtered = state.rows.filter((row) =>
      this.filters.every((matches) => matches(row)),
    );

    if (this.headOnly) {
      return {
        data: null,
        error: null,
        count: this.countExact ? filtered.length : null,
      };
    }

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
    } else if (this.limitValue !== null) {
      sliced = sorted.slice(0, this.limitValue);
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

    return {
      data: projected,
      error: null,
      count: this.countExact ? filtered.length : projected.length,
    };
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

vi.mock("@/core/profiles/services/ProfileService", () => ({
  profileService: {
    getProfileById: vi.fn(async () => null),
    getProfilesByIds: vi.fn(async () => []),
    getAccessibleProfileById: vi.fn(async () => null),
    getAccessibleProfilesByIds: vi.fn(async () => []),
  },
}));

vi.mock("@/core/mobility/services/DriverEarningsReadService", () => ({
  DriverEarningsReadService: { list: vi.fn(async () => []) },
}));

vi.mock("@/core/mobility/services/RideRatingService", () => ({
  RideRatingService: {},
}));

vi.mock(
  "@/core/work-opportunities/services/VagaPublicationDistributionService",
  () => ({
    VagaPublicationDistributionService: {
      distributePublishedVaga: vi.fn(async () => undefined),
    },
  }),
);

import { AdminFraudService } from "../AdminFraudService";
import { AdminMotoboyReadService } from "../AdminMotoboyReadService";
import { AdminVagasService } from "../AdminVagasService";
import { AdminVagasService as AdminVagasRuntimeService } from "../AdminVagasRuntimeService";
import { getDriverProfiles } from "@/core/mobility/services/MobilityServiceDriverQueries";
import { DriverModerationEventsService } from "@/core/mobility/services/DriverModerationEventsService";

function isoAt(base: string, offsetSeconds: number): string {
  return new Date(Date.parse(base) + offsetSeconds * 1000).toISOString();
}

beforeEach(() => {
  tables.states.clear();
});

describe("AdminMotoboyReadService.listStatsRows — esgotamento (onda 21)", () => {
  it("devolve todas as linhas de estatistica alem do teto de 1000", async () => {
    const state = tableState("ride_requests");
    // 2600 entregas motoboy + 300 de outro modo (filtradas).
    for (let i = 0; i < 2900; i += 1) {
      state.rows.push({
        id: `ride-${i}`,
        ride_mode: i < 2600 ? "motoboy" : "passenger",
        status: i % 5 === 0 ? "failed_delivery" : "delivered",
        created_at: isoAt("2026-01-01T00:00:00.000Z", i),
        driver_profile_id: `driver-${i % 40}`,
      });
    }

    const rows = await AdminMotoboyReadService.listStatsRows();

    expect(rows).toHaveLength(2600);
    expect(rows.filter((r) => r.status === "failed_delivery")).toHaveLength(520);
    expect(rows.every((r) => r.driver_profile_id !== undefined)).toBe(true);
  });

  it("conjunto vazio devolve [], sem lancar", async () => {
    await expect(AdminMotoboyReadService.listStatsRows()).resolves.toEqual([]);
  });

  it("erro na segunda pagina lanca — nenhuma estatistica parcial", async () => {
    const state = tableState("ride_requests");
    for (let i = 0; i < 1500; i += 1) {
      state.rows.push({
        id: `ride-${i}`,
        ride_mode: "motoboy",
        status: "delivered",
        created_at: isoAt("2026-01-01T00:00:00.000Z", i),
        driver_profile_id: "driver-1",
      });
    }
    state.failAfterQueries = 1;

    await expect(AdminMotoboyReadService.listStatsRows()).rejects.toBeTruthy();
  });
});

describe("getDriverProfiles (runtime de mobilidade) — esgotamento (onda 21)", () => {
  function driverRow(i: number): Row {
    return {
      profile_id: `driver-${String(i).padStart(5, "0")}`,
      rating: 4.5,
      total_rides: i,
      is_verified: true,
      created_at: isoAt("2026-01-01T00:00:00.000Z", i),
      updated_at: isoAt("2026-01-01T00:00:00.000Z", i),
      license_number: `CNH-${i}`,
      license_category: "A",
      license_expiry: "2030-01-01",
      license_state: "BA",
      vehicle_model: "CG 160",
      vehicle_color: "preta",
      vehicle_plate: `ABC${i}`,
      vehicle_year: 2022,
      profiles: {
        name: `Motorista ${i}`,
        display_name: `Motorista ${i}`,
        avatar_url: null,
        neighborhood: "Centro",
        city: "Salvador",
      },
    };
  }

  it("lista o diretorio inteiro alem do teto de 1000", async () => {
    const state = tableState("driver_data");
    for (let i = 0; i < 2300; i += 1) state.rows.push(driverRow(i));

    const result = await getDriverProfiles();

    expect(result.error).toBeNull();
    expect(result.data).toHaveLength(2300);
    const last = result.data[0] as { profile_id?: string; name?: string };
    expect(last.profile_id).toBe("driver-02299");
    expect(last.name).toBe("Motorista 2299");
  });

  it("erro na segunda pagina devolve data vazio com erro — nenhum diretorio parcial", async () => {
    const state = tableState("driver_data");
    for (let i = 0; i < 1500; i += 1) state.rows.push(driverRow(i));
    state.failAfterQueries = 1;

    const result = await getDriverProfiles();

    expect(result.data).toEqual([]);
    expect(result.error).toBeTruthy();
  });

  it("diretorio vazio devolve [] sem erro", async () => {
    const result = await getDriverProfiles();
    expect(result).toEqual({ data: [], error: null });
  });
});

describe("DriverModerationEventsService.listLatestDecisionsByDriverProfiles — esgotamento (onda 21)", () => {
  it("acha a decisao vigente de todos alem de 1000 eventos combinados", async () => {
    const state = tableState("driver_moderation_events");
    // Motorista antigo: a unica decisao dele e velha — com o
    // teto de 1000, ela caia fora da janela e o painel lia
    // "sem decisao".
    state.rows.push({
      id: "evt-antigo",
      driver_profile_id: "driver-antigo",
      admin_profile_id: "admin-1",
      action: "approved",
      reason: null,
      metadata: {},
      created_at: "2025-06-01T00:00:00.000Z",
    });
    // 1500 decisoes mais novas de outros motoristas.
    for (let i = 0; i < 1500; i += 1) {
      state.rows.push({
        id: `evt-${i}`,
        driver_profile_id: `driver-${i}`,
        admin_profile_id: "admin-1",
        action: i % 2 === 0 ? "approved" : "rejected",
        reason: null,
        metadata: {},
        created_at: isoAt("2026-01-01T00:00:00.000Z", i * 60),
      });
    }
    // driver-0 ganha uma segunda decisao, mais nova: rejected vence.
    state.rows.push({
      id: "evt-driver0-nova",
      driver_profile_id: "driver-0",
      admin_profile_id: "admin-1",
      action: "rejected",
      reason: "documento invalido",
      metadata: {},
      created_at: "2026-02-01T00:00:00.000Z",
    });
    // Acoes que nao sao decisao nao entram.
    state.rows.push({
      id: "evt-suspensao",
      driver_profile_id: "driver-antigo",
      admin_profile_id: "admin-1",
      action: "suspended",
      reason: null,
      metadata: {},
      created_at: "2026-03-01T00:00:00.000Z",
    });

    const ids = [
      "driver-antigo",
      ...Array.from({ length: 1500 }, (_, i) => `driver-${i}`),
    ];
    const decisions =
      await DriverModerationEventsService.listLatestDecisionsByDriverProfiles(ids);

    expect(decisions.size).toBe(1501);
    expect(decisions.get("driver-antigo")?.action).toBe("approved");
    expect(decisions.get("driver-antigo")?.id).toBe("evt-antigo");
    expect(decisions.get("driver-0")?.action).toBe("rejected");
    expect(decisions.get("driver-0")?.id).toBe("evt-driver0-nova");
    expect(decisions.get("driver-1499")?.action).toBe("rejected");
  });

  it("erro na segunda pagina lanca — nenhum mapa parcial", async () => {
    const state = tableState("driver_moderation_events");
    for (let i = 0; i < 1500; i += 1) {
      state.rows.push({
        id: `evt-${i}`,
        driver_profile_id: `driver-${i}`,
        admin_profile_id: "admin-1",
        action: "approved",
        reason: null,
        metadata: {},
        created_at: isoAt("2026-01-01T00:00:00.000Z", i * 60),
      });
    }
    state.failAfterQueries = 1;

    await expect(
      DriverModerationEventsService.listLatestDecisionsByDriverProfiles(
        Array.from({ length: 1500 }, (_, i) => `driver-${i}`),
      ),
    ).rejects.toBeTruthy();
  });

  it("sem ids devolve mapa vazio sem consultar", async () => {
    const decisions =
      await DriverModerationEventsService.listLatestDecisionsByDriverProfiles([]);
    expect(decisions.size).toBe(0);
    expect(tableState("driver_moderation_events").queries).toBe(0);
  });
});

describe("AdminFraudService — superficies limpas travadas (onda 21)", () => {
  it("getStats conta exato com head, alem do teto de 1000", async () => {
    const state = tableState("fraud_alerts");
    for (let i = 0; i < 1200; i += 1) {
      state.rows.push({
        id: `alert-${i}`,
        ride_id: `ride-${i}`,
        driver_profile_id: "driver-1",
        status: i < 700 ? "pending" : "reviewed",
        severity: i < 300 ? "critical" : "low",
        fraud_type: "gps_spoofing",
        description: null,
        evidence: null,
        created_at: isoAt("2026-01-01T00:00:00.000Z", i),
      });
    }

    const stats = await AdminFraudService.getStats();

    expect(stats).toEqual({ total: 1200, pending: 700, critical: 300 });
  });

  it("getAlerts respeita o limite declarado de 50, mais recentes primeiro", async () => {
    const state = tableState("fraud_alerts");
    for (let i = 0; i < 120; i += 1) {
      state.rows.push({
        id: `alert-${i}`,
        ride_id: `ride-${i}`,
        driver_profile_id: "driver-1",
        status: "pending",
        severity: "low",
        fraud_type: "gps_spoofing",
        description: null,
        evidence: null,
        created_at: isoAt("2026-01-01T00:00:00.000Z", i),
      });
    }

    const alerts = await AdminFraudService.getAlerts(50);

    expect(alerts).toHaveLength(50);
    expect(alerts[0]?.id).toBe("alert-119");
  });

  it("getRideSummaries devolve um resumo por id pedido", async () => {
    const state = tableState("ride_requests");
    for (let i = 0; i < 60; i += 1) {
      state.rows.push({
        id: `ride-${i}`,
        origin: `Origem ${i}`,
        destination: `Destino ${i}`,
      });
    }

    const summaries = await AdminFraudService.getRideSummaries(
      Array.from({ length: 60 }, (_, i) => `ride-${i}`),
    );

    expect(summaries).toHaveLength(60);
    expect(summaries.find((s) => s.id === "ride-59")?.destination).toBe(
      "Destino 59",
    );
  });
});

describe("AdminVagasRuntimeService — re-export travado (onda 21)", () => {
  it("e o proprio AdminVagasService esgotado na onda 18", () => {
    expect(AdminVagasRuntimeService).toBe(AdminVagasService);
  });
});
