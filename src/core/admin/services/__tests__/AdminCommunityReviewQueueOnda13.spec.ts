import { beforeEach, describe, expect, it, vi } from "vitest";

// Admin onda 13: a fila de itens em revisao das telas de
// comunidade cortava em 100 itens em silencio — a mesma
// familia das ondas 6/7/9/10b/11/12, agora no
// AdminCommunityAlertsService e no AdminCommunityIssuesService:
//
// - `getAlertsUnderReview`/`getIssuesUnderReview`: a consulta
//   da fila tinha `.limit(100)`. A aba "Sob Revisao" mostra um
//   selo com a contagem exata de itens em revisao (vinda das
//   estatisticas agregadas), mas a lista renderiza o array
//   inteiro sem paginacao — alem do 100o item, o restante da
//   fila ficava inalcancavel na propria aba: o selo dizia 250
//   e a lista mostrava 100, sem nenhum aviso.
//
// O contrato novo: as duas filas paginam com `.range()`
// (ordem estavel: report_count desc com desempate por id)
// ate esgotar o conjunto — mesmo desenho das ondas
// 9/10b/11/12, reusando o helper local `fetchAllPagedRows`.
// Erro em qualquer pagina preserva a postura de erro dos
// metodos (devolver []) — nada de fila parcial disfarcada
// de completa.
//
// O fake emula a semantica do PostgREST sobre datasets em
// memoria — inclusive o teto padrao de 1000 linhas de uma
// consulta sem range/limit. Contra o servico antigo, os
// testes falham com o numero do corte (100), nao por string.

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
  private limitValue: number | null = null;
  private columns = "*";
  private countExact = false;

  constructor(private readonly table: string) {}

  select(columns?: string, options?: { count?: "exact"; head?: boolean }) {
    this.columns = columns ?? "*";
    this.countExact = options?.count === "exact";
    return this;
  }

  insert() {
    return this;
  }

  update() {
    return this;
  }

  delete() {
    return this;
  }

  eq(column: string, value: unknown) {
    this.filters.push((row) => row[column] === value);
    return this;
  }

  in(column: string, values: readonly unknown[]) {
    this.filters.push((row) => values.includes(row[column]));
    return this;
  }

  or(_filter: string) {
    // A busca textual nao e exercitada por esta spec.
    return this;
  }

  gt(column: string, value: unknown) {
    this.filters.push((row) => Number(row[column] ?? 0) > Number(value));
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

  limit(count: number) {
    this.limitValue = count;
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

    let sliced: Row[];
    if (this.rangeSpec) {
      sliced = sorted.slice(this.rangeSpec[0], this.rangeSpec[1] + 1);
    } else if (this.limitValue !== null) {
      sliced = sorted.slice(0, this.limitValue);
    } else {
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
      count: this.countExact ? filtered.length : null,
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
    rpc: vi.fn(async () => ({ data: {}, error: null })),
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

vi.mock("@/core/community/alerts", () => ({
  communityAlertService: {
    removeAlert: vi.fn(async () => true),
    clearUnderReview: vi.fn(async () => true),
    endAlert: vi.fn(async () => true),
  },
}));

vi.mock("@/core/community-issues/services/CommunityIssueService", () => ({
  communityIssueService: {
    updateStatus: vi.fn(async () => true),
    updatePriority: vi.fn(async () => true),
    removeIssue: vi.fn(async () => true),
    clearUnderReview: vi.fn(async () => true),
  },
}));

import { adminCommunityAlertsService } from "../AdminCommunityAlertsService";
import { adminCommunityIssuesService } from "../AdminCommunityIssuesService";

function isoAtMinute(minute: number): string {
  return new Date(Date.UTC(2026, 0, 1) + minute * 60000).toISOString();
}

function alertRow(
  id: number,
  overrides: Partial<Row> = {},
): Row {
  return {
    id: `alert-${String(id).padStart(4, "0")}`,
    profile_id: "profile-author",
    type: "risco_na_via",
    status: "ativo",
    location_id: "loc-1",
    latitude: null,
    longitude: null,
    neighborhood_display: "Nordeste de Amaralina",
    city: "Salvador",
    description: "descricao do alerta",
    report_count: id,
    under_review: true,
    created_at: "2026-01-01T00:00:00.000Z",
    updated_at: "2026-01-01T00:00:00.000Z",
    removed_at: null,
    removal_reason: null,
    author_profile: { display_name: "Autora", avatar_url: null },
    ...overrides,
  };
}

function alertReportRow(id: number, alertId: string, minute: number): Row {
  return {
    id: `arep-${String(id).padStart(5, "0")}`,
    alert_id: alertId,
    reason: "spam",
    created_at: isoAtMinute(minute),
    reporter_profile: { display_name: "Denunciante" },
  };
}

function issueRow(
  id: number,
  overrides: Partial<Row> = {},
): Row {
  return {
    id: `issue-${String(id).padStart(4, "0")}`,
    author_profile_id: "profile-author",
    location_id: "loc-1",
    category: "iluminacao",
    status: "aberto",
    priority: "media",
    title: "Poste apagado",
    description: "descricao da issue",
    images: null,
    neighborhood: "Nordeste de Amaralina",
    neighborhood_display: "Nordeste de Amaralina",
    city: "Salvador",
    address_reference: null,
    support_count: 0,
    comments_count: 0,
    report_count: id,
    under_review: true,
    removed_at: null,
    removal_reason: null,
    resolved_at: null,
    created_at: "2026-01-01T00:00:00.000Z",
    updated_at: "2026-01-01T00:00:00.000Z",
    author_profile: { display_name: "Autor", avatar_url: null },
    ...overrides,
  };
}

function seedAlerts(count: number) {
  const rows: Row[] = [];
  for (let i = 1; i <= count; i += 1) rows.push(alertRow(i));
  store.tables.set("community_alerts", rows);
}

function seedIssues(count: number) {
  const rows: Row[] = [];
  for (let i = 1; i <= count; i += 1) rows.push(issueRow(i));
  store.tables.set("community_issues", rows);
}

beforeEach(() => {
  store.tables = new Map();
  store.queries = 0;
  store.failAfterQueries = null;
});

describe("AdminCommunityAlertsService — fila de revisao sem teto (onda 13)", () => {
  it("getAlertsUnderReview devolve todos os alertas da fila alem de 100", async () => {
    seedAlerts(250);

    const queue = await adminCommunityAlertsService.getAlertsUnderReview();

    expect(queue).toHaveLength(250);
    // Ordem da fila preservada: mais denunciados primeiro.
    expect(queue[0].id).toBe("alert-0250");
    expect(queue[249].id).toBe("alert-0001");
  });

  it("getAlertsUnderReview esgota alem de uma pagina de 1000", async () => {
    seedAlerts(1200);

    const queue = await adminCommunityAlertsService.getAlertsUnderReview();

    expect(queue).toHaveLength(1200);
  });

  it("getAlertsUnderReview mantem os filtros da fila (sob revisao e ativo)", async () => {
    store.tables.set("community_alerts", [
      alertRow(1),
      alertRow(2, { under_review: false }),
      alertRow(3, { status: "encerrado" }),
      alertRow(4, { status: "removido" }),
    ]);

    const queue = await adminCommunityAlertsService.getAlertsUnderReview();

    expect(queue.map((alert) => alert.id)).toEqual(["alert-0001"]);
  });

  it("getAlertsUnderReview desempata report_count igual por id (ordem estavel entre paginas)", async () => {
    store.tables.set("community_alerts", [
      alertRow(1, { report_count: 7 }),
      alertRow(2, { report_count: 7 }),
      alertRow(3, { report_count: 7 }),
    ]);

    const queue = await adminCommunityAlertsService.getAlertsUnderReview();

    expect(queue.map((alert) => alert.id)).toEqual([
      "alert-0003",
      "alert-0002",
      "alert-0001",
    ]);
  });

  it("getAlertsUnderReview anexa as denuncias dos itens da fila", async () => {
    store.tables.set("community_alerts", [alertRow(1)]);
    store.tables.set("community_alert_reports", [
      alertReportRow(1, "alert-0001", 1),
      alertReportRow(2, "alert-0001", 2),
      alertReportRow(3, "alert-0001", 3),
    ]);

    const queue = await adminCommunityAlertsService.getAlertsUnderReview();

    expect(queue).toHaveLength(1);
    expect(queue[0].reports).toHaveLength(3);
  });

  it("falha numa pagina da fila devolve lista vazia, nao a 1a pagina disfarcada", async () => {
    seedAlerts(1200);
    // Consulta 1 = 1a pagina da fila (1000); a 2a pagina falha.
    store.failAfterQueries = 1;

    const queue = await adminCommunityAlertsService.getAlertsUnderReview();

    expect(queue).toEqual([]);
  });

  it("fila vazia continua honesta: nenhum item inventado", async () => {
    store.tables.set("community_alerts", [
      alertRow(1, { under_review: false }),
    ]);

    const queue = await adminCommunityAlertsService.getAlertsUnderReview();

    expect(queue).toEqual([]);
  });
});

describe("AdminCommunityIssuesService — fila de revisao sem teto (onda 13)", () => {
  it("getIssuesUnderReview devolve todas as issues da fila alem de 100", async () => {
    seedIssues(250);

    const queue = await adminCommunityIssuesService.getIssuesUnderReview();

    expect(queue).toHaveLength(250);
    expect(queue[0].id).toBe("issue-0250");
    expect(queue[249].id).toBe("issue-0001");
  });

  it("getIssuesUnderReview esgota alem de uma pagina de 1000", async () => {
    seedIssues(1200);

    const queue = await adminCommunityIssuesService.getIssuesUnderReview();

    expect(queue).toHaveLength(1200);
  });

  it("getIssuesUnderReview mantem o filtro da fila (so sob revisao)", async () => {
    store.tables.set("community_issues", [
      issueRow(1),
      issueRow(2, { under_review: false }),
    ]);

    const queue = await adminCommunityIssuesService.getIssuesUnderReview();

    expect(queue.map((issue) => issue.id)).toEqual(["issue-0001"]);
  });

  it("falha numa pagina da fila devolve lista vazia, nao a 1a pagina disfarcada", async () => {
    seedIssues(1200);
    store.failAfterQueries = 1;

    const queue = await adminCommunityIssuesService.getIssuesUnderReview();

    expect(queue).toEqual([]);
  });

  it("fila vazia continua honesta: nenhum item inventado", async () => {
    store.tables.set("community_issues", [
      issueRow(1, { under_review: false }),
    ]);

    const queue = await adminCommunityIssuesService.getIssuesUnderReview();

    expect(queue).toEqual([]);
  });
});
