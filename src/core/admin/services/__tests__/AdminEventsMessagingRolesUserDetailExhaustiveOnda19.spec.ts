import { beforeEach, describe, expect, it, vi } from "vitest";

// Admin onda 19: quatro servicos do admin que nenhuma onda
// anterior tinha auditado na otica da familia "numero/lista
// derivada com teto silencioso" (ondas 6-18):
//
// - AdminEventsService.getStats(): um unico `.select("status")`
//   sem range nem ordem — total e contagens por status sobre
//   ate 1000 eventos arbitrarios.
// - AdminEventsService.getEventParticipants(eventId): consulta
//   unica sem range nem ordem — alem de 1000 participantes, o
//   restante sumia da lista em silencio.
// - AdminMessagingService.getStats(): conversas num unico
//   `.select("status, is_active")` sem range — total/ativas/
//   bloqueadas sobre ate 1000 conversas. (totalMessages ja usa
//   count exato com head — limpo, travado aqui.)
// - AdminRolesService: getStats() (`.select("*")` unico),
//   getRolesList(), getExpiringRoles(), getUserRoleHistory() e
//   getUsersByRole() — todos consulta unica sem range.
// - AdminUserDetailService.loadRideReports(userId): as tres
//   consultas de ride_reports sem range — as listas de
//   denuncias feitas/recebidas da tela de detalhe do usuario
//   cortadas em 1000 por consulta, em silencio.
//
// O contrato novo: toda leitura que se apresenta como total ou
// lista completa pagina com `.range()` (ordem estavel com
// desempate) ate esgotar o conjunto filtrado, pelo desenho das
// ondas 9/10b/11/18. Erro em qualquer pagina preserva a postura
// de cada metodo (stats e participantes lancam; listas de
// papeis devolvem []; loadRideReports tratava a consulta com
// erro como vazia — corrigido na onda 289A, que lanca) — nada
// de numero/lista
// parcial disfarcado de completo.
//
// O fake emula a semantica do PostgREST sobre datasets em
// memoria por tabela — inclusive o teto padrao de 1000 linhas
// de uma consulta sem range/limit, que e o que torna o defeito
// real provavel: contra os servicos antigos, os testes de
// esgotamento falham com os numeros da janela.

type Row = Record<string, unknown>;

type QueryPayload = {
  data: Row[] | null;
  error: { message?: string | null; code?: string | null } | null;
  count?: number | null;
};

type SingleQueryPayload = {
  data: Row | null;
  error: QueryPayload["error"];
  count?: number | null;
};

const POSTGREST_DEFAULT_MAX_ROWS = 1000;

const store = vi.hoisted(() => ({
  tables: {} as Record<string, Row[]>,
  queriesByTable: {} as Record<string, number>,
  failAfterByTable: {} as Record<string, number | null>,
}));

function resolveColumn(row: Row, column: string): unknown {
  if (column in row) return row[column];
  const suffix = column.split(".").pop() as string;
  return row[suffix];
}

class FakeBuilder implements PromiseLike<QueryPayload> {
  private filters: Array<(row: Row) => boolean> = [];
  private orders: Array<{ column: string; ascending: boolean }> = [];
  private rangeSpec: [number, number] | null = null;
  private columns = "*";
  private head = false;

  constructor(private readonly table: string) {}

  select(columns?: string, options?: { count?: string; head?: boolean }) {
    this.columns = columns ?? "*";
    this.head = options?.head === true;
    return this;
  }

  update(_values: Record<string, unknown>) {
    return this;
  }

  delete() {
    return this;
  }

  eq(column: string, value: unknown) {
    this.filters.push((row) => resolveColumn(row, column) === value);
    return this;
  }

  neq(column: string, value: unknown) {
    this.filters.push((row) => resolveColumn(row, column) !== value);
    return this;
  }

  in(column: string, values: readonly unknown[]) {
    this.filters.push((row) => values.includes(resolveColumn(row, column)));
    return this;
  }

  or(_filter: string) {
    return this;
  }

  ilike(_column: string, _pattern: string) {
    return this;
  }

  not(column: string, operator: string, value: unknown) {
    if (operator === "is" && value === null) {
      this.filters.push(
        (row) => row[column] !== null && row[column] !== undefined,
      );
    }
    return this;
  }

  gte(column: string, value: unknown) {
    this.filters.push((row) => String(row[column] ?? "") >= String(value));
    return this;
  }

  lte(column: string, value: unknown) {
    this.filters.push((row) => String(row[column] ?? "") <= String(value));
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
    store.queriesByTable[this.table] =
      (store.queriesByTable[this.table] ?? 0) + 1;
    const failAfter = store.failAfterByTable[this.table] ?? null;
    if (failAfter !== null && store.queriesByTable[this.table] > failAfter) {
      return { data: null, error: { message: "falha simulada" }, count: null };
    }

    const rows = store.tables[this.table] ?? [];
    const filtered = rows.filter((row) =>
      this.filters.every((matches) => matches(row)),
    );

    const sorted = [...filtered].sort((a, b) => {
      for (const spec of this.orders) {
        const av = resolveColumn(a, spec.column);
        const bv = resolveColumn(b, spec.column);
        if (av === bv) continue;
        const cmp = String(av ?? "") < String(bv ?? "") ? -1 : 1;
        return spec.ascending ? cmp : -cmp;
      }
      return 0;
    });

    if (this.head) {
      return { data: null, error: null, count: filtered.length };
    }

    let sliced: Row[];
    if (this.rangeSpec) {
      sliced = sorted.slice(this.rangeSpec[0], this.rangeSpec[1] + 1);
    } else {
      // Sem range/limit, o PostgREST aplica o teto padrao da
      // requisicao: e este corte que os servicos antigos sofriam
      // em silencio.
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

    return { data: projected, error: null, count: filtered.length };
  }

  maybeSingle(): Promise<SingleQueryPayload> {
    const payload = this.execute();
    return Promise.resolve({
      data: payload.data?.[0] ?? null,
      error: payload.error,
      count: payload.count,
    });
  }

  single(): Promise<SingleQueryPayload> {
    return this.maybeSingle();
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

vi.mock("@/core/community-events", () => ({
  eventMutationService: { leaveEvent: vi.fn(async () => undefined) },
}));

vi.mock("@/core/messaging", () => ({
  classifiedMessagingService: {
    getConversationWithDetails: vi.fn(async () => null),
    listMessages: vi.fn(async () => []),
    moderateConversation: vi.fn(async () => undefined),
    unblockConversation: vi.fn(async () => undefined),
    closeConversation: vi.fn(async () => undefined),
    reopenConversation: vi.fn(async () => undefined),
  },
}));

vi.mock("@/core/infrastructure/edge-functions/edgeFunctionBroker", () => ({
  invokeSupabaseBroker: vi.fn(async () => {
    throw new Error("broker nao exercitado nesta spec");
  }),
}));

vi.mock("@/core/profiles/services/ProfileService", () => ({
  profileService: {
    getAccessibleProfilesByIds: vi.fn(async (ids: string[]) =>
      ids.map((id) => ({ id, name: `Nome ${id}` })),
    ),
  },
}));

vi.mock("@/core/admin/services/AdminDriverDetailReadService", () => ({
  AdminDriverDetailReadService: { get: vi.fn(async () => null) },
}));

vi.mock("@/core/mobility/services/runtime", () => ({
  DriverModerationEventsService: {
    listByDriverProfile: vi.fn(async () => []),
  },
}));

import { adminEventsService } from "../AdminEventsService";
import { adminMessagingService } from "../AdminMessagingService";
import { adminRolesService } from "../AdminRolesService";
import { AdminUserDetailService } from "../AdminUserDetailService";

const id = (n: number) =>
  `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;

beforeEach(() => {
  store.tables = {};
  store.queriesByTable = {};
  store.failAfterByTable = {};
});

describe("AdminEventsService.getStats — esgotamento (onda 19)", () => {
  it("conta o conjunto inteiro alem do teto de 1000", async () => {
    const rows: Row[] = [];
    for (let i = 0; i < 2600; i += 1) {
      rows.push({
        id: id(i),
        status:
          i < 2000
            ? "upcoming"
            : i < 2300
              ? "ongoing"
              : i < 2500
                ? "completed"
                : "cancelled",
      });
    }
    store.tables.events = rows;

    const stats = await adminEventsService.getStats();
    expect(stats).toEqual({
      total: 2600,
      upcoming: 2000,
      ongoing: 300,
      completed: 200,
      cancelled: 100,
      // Onda 319A: status fora do contrato tem bucket proprio.
      unknown: 0,
    });
  });

  it("conjunto vazio devolve zeros, sem lancar", async () => {
    const stats = await adminEventsService.getStats();
    expect(stats.total).toBe(0);
  });

  it("erro na segunda pagina lanca — nenhum total parcial", async () => {
    store.tables.events = Array.from({ length: 1500 }, (_, i) => ({
      id: id(i),
      status: "upcoming",
    }));
    store.failAfterByTable.events = 1;

    await expect(adminEventsService.getStats()).rejects.toBeTruthy();
  });
});

describe("AdminEventsService.getEventParticipants — esgotamento (onda 19)", () => {
  it("lista todos os participantes do evento, alem de 1000", async () => {
    store.tables.event_participants = [
      ...Array.from({ length: 1500 }, (_, i) => ({
        event_id: "event-1",
        profile_id: id(i),
      })),
      ...Array.from({ length: 5 }, (_, i) => ({
        event_id: "event-2",
        profile_id: id(5000 + i),
      })),
    ];

    const participants =
      await adminEventsService.getEventParticipants("event-1");
    expect(participants).toHaveLength(1500);
  });

  it("erro na segunda pagina lanca — nenhuma lista parcial", async () => {
    store.tables.event_participants = Array.from({ length: 1500 }, (_, i) => ({
      event_id: "event-1",
      profile_id: id(i),
    }));
    store.failAfterByTable.event_participants = 1;

    await expect(
      adminEventsService.getEventParticipants("event-1"),
    ).rejects.toBeTruthy();
  });
});

describe("AdminMessagingService.getStats — esgotamento (onda 19)", () => {
  it("conta conversas alem do teto de 1000 e mensagens por count exato", async () => {
    store.tables.conversations = Array.from({ length: 2600 }, (_, i) => ({
      id: id(i),
      status: i >= 2400 ? "blocked" : "active",
      is_active: i < 2000,
    }));
    store.tables.messages = [{ id: id(1) }, { id: id(2) }, { id: id(3) }];

    const stats = await adminMessagingService.getStats();
    expect(stats).toEqual({
      totalConversations: 2600,
      activeConversations: 2000,
      blockedConversations: 200,
      totalMessages: 3,
    });
  });

  it("erro na segunda pagina das conversas lanca", async () => {
    store.tables.conversations = Array.from({ length: 1500 }, (_, i) => ({
      id: id(i),
      status: "active",
      is_active: true,
    }));
    store.failAfterByTable.conversations = 1;

    await expect(adminMessagingService.getStats()).rejects.toBeTruthy();
  });
});

function roleRow(n: number, overrides: Partial<Row> = {}): Row {
  return {
    id: id(n),
    user_id: id(100000 + n),
    role: n % 2 === 0 ? "admin" : "moderator",
    granted_by: null,
    granted_at: "2020-01-01T00:00:00.000Z",
    expires_at: null,
    is_active: true,
    ...overrides,
  };
}

describe("AdminRolesService — esgotamento (onda 19)", () => {
  it("getStats conta o conjunto inteiro alem de 1000", async () => {
    const now = new Date().toISOString();
    const past = new Date(Date.now() - 30 * 24 * 3600 * 1000).toISOString();
    store.tables.user_roles = Array.from({ length: 2600 }, (_, i) =>
      roleRow(i, {
        is_active: i < 2000,
        expires_at: i < 250 ? past : null,
        granted_at: i < 400 ? now : "2020-01-01T00:00:00.000Z",
      }),
    );

    const stats = await adminRolesService.getStats();
    expect(stats.totalRoles).toBe(2600);
    expect(stats.activeRoles).toBe(2000);
    expect(stats.expiredRoles).toBe(250);
    expect(stats.byRole).toEqual({ admin: 1300, moderator: 1300 });
    expect(stats.recentGrants).toBe(400);
  });

  it("getStats: erro na segunda pagina lanca", async () => {
    store.tables.user_roles = Array.from({ length: 1500 }, (_, i) =>
      roleRow(i),
    );
    store.failAfterByTable.user_roles = 1;

    await expect(adminRolesService.getStats()).rejects.toBeTruthy();
  });

  it("getRolesList devolve a lista inteira alem de 1000", async () => {
    store.tables.user_roles = Array.from({ length: 1500 }, (_, i) =>
      roleRow(i),
    );

    const roles = await adminRolesService.getRolesList();
    expect(roles).toHaveLength(1500);
  });

  it("getRolesList: erro na segunda pagina lanca — erro != vazio, nada parcial", async () => {
    store.tables.user_roles = Array.from({ length: 1500 }, (_, i) =>
      roleRow(i),
    );
    store.failAfterByTable.user_roles = 1;

    await expect(adminRolesService.getRolesList()).rejects.toBeTruthy();
  });

  it("getExpiringRoles/getUsersByRole/getUserRoleHistory: erro lanca — erro != vazio", async () => {
    store.tables.user_roles = Array.from({ length: 1500 }, (_, i) =>
      roleRow(i, { is_active: true, expires_at: new Date(Date.now() + 86400000).toISOString() }),
    );
    store.failAfterByTable.user_roles = 1;
    await expect(adminRolesService.getExpiringRoles(7)).rejects.toBeTruthy();

    store.failAfterByTable.user_roles = 1;
    await expect(adminRolesService.getUsersByRole("admin")).rejects.toBeTruthy();

    store.tables.role_history = Array.from({ length: 1500 }, (_, i) => ({
      id: id(i),
      user_id: "user-1",
      role: "admin",
      action: "granted",
      performed_by: null,
      performed_at: "2026-01-01T00:00:00.000Z",
      reason: null,
    }));
    store.failAfterByTable.role_history = 1;
    await expect(
      adminRolesService.getUserRoleHistory("user-1"),
    ).rejects.toBeTruthy();
  });

  it("getExpiringRoles lista todos os que vencem na janela, alem de 1000", async () => {
    const soon = new Date(Date.now() + 2 * 24 * 3600 * 1000).toISOString();
    store.tables.user_roles = [
      ...Array.from({ length: 1500 }, (_, i) =>
        roleRow(i, { is_active: true, expires_at: soon }),
      ),
      roleRow(9001, { is_active: false, expires_at: soon }),
      roleRow(9002, { is_active: true, expires_at: null }),
    ];

    const expiring = await adminRolesService.getExpiringRoles(7);
    expect(expiring).toHaveLength(1500);
  });

  it("getUsersByRole lista todos os ativos do papel, alem de 1000", async () => {
    store.tables.user_roles = [
      ...Array.from({ length: 1500 }, (_, i) =>
        roleRow(i, { role: "admin", is_active: true }),
      ),
      ...Array.from({ length: 100 }, (_, i) =>
        roleRow(5000 + i, { role: "moderator", is_active: true }),
      ),
      roleRow(9001, { role: "admin", is_active: false }),
    ];

    const users = await adminRolesService.getUsersByRole("admin");
    expect(users).toHaveLength(1500);
  });

  it("getUserRoleHistory devolve o historico inteiro, alem de 1000", async () => {
    store.tables.role_history = [
      ...Array.from({ length: 1500 }, (_, i) => ({
        id: id(i),
        user_id: "user-1",
        role: "admin",
        action: "granted",
        performed_by: null,
        performed_at: "2026-01-01T00:00:00.000Z",
        reason: null,
      })),
      {
        id: id(9001),
        user_id: "user-2",
        role: "admin",
        action: "granted",
        performed_by: null,
        performed_at: "2026-01-01T00:00:00.000Z",
        reason: null,
      },
    ];

    const history = await adminRolesService.getUserRoleHistory("user-1");
    expect(history).toHaveLength(1500);
  });
});

describe("AdminUserDetailService.loadRideReports — esgotamento (onda 19)", () => {
  function reportRow(n: number, overrides: Partial<Row> = {}): Row {
    return {
      id: id(n),
      title: `Denuncia ${n}`,
      description: "Descricao",
      severity: "high",
      status: "pending",
      created_at: "2026-01-01T00:00:00.000Z",
      reported_at: "2026-01-01T00:00:00.000Z",
      reporter_profile_id: "reporter-1",
      passenger_profile_id: "passenger-1",
      driver_profile_id: "driver-1",
      ...overrides,
    };
  }

  it("lista denuncias feitas e recebidas alem de 1000 por consulta", async () => {
    store.tables.ride_reports = [
      ...Array.from({ length: 1500 }, (_, i) =>
        reportRow(i, { reporter_profile_id: "user-1" }),
      ),
      ...Array.from({ length: 1200 }, (_, i) =>
        reportRow(10000 + i, {
          reporter_profile_id: "reporter-9",
          passenger_profile_id: "user-1",
        }),
      ),
    ];

    const { reportsMade, reportsReceived } =
      await AdminUserDetailService.loadRideReports("user-1");
    expect(reportsMade).toHaveLength(1500);
    expect(reportsReceived).toHaveLength(1200);
    expect(reportsMade[0].reporter_name).toBe("Nome user-1");
  });

  it("erro na segunda pagina de uma consulta lanca — nada parcial nem vazio (289A)", async () => {
    store.tables.ride_reports = Array.from({ length: 1500 }, (_, i) =>
      reportRow(i, { reporter_profile_id: "user-1" }),
    );
    store.failAfterByTable.ride_reports = 1;

    await expect(
      AdminUserDetailService.loadRideReports("user-1"),
    ).rejects.toThrow();
  });
});
