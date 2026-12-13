import { beforeEach, describe, expect, it, vi } from "vitest";

// Admin onda 12: as denuncias por item e os termos bloqueados
// das telas de comunidade cortavam em tetos silenciosos — a
// mesma familia das ondas 6/7/9/10b/11, agora no
// AdminCommunityAlertsService e no AdminCommunityIssuesService:
//
// - `getReportsForAlerts`/`getReportsForIssues` (helpers
//   privados das listagens): a consulta unica tinha
//   `.limit(2000)` sobre o total de denuncias dos itens da
//   pagina e o agrupamento descartava em silencio tudo alem
//   da 100a denuncia de cada item (`reports.length >= 100`).
//   Um alerta/issue muito denunciado exibia 100 denuncias
//   como se fossem todas, e o restante nem aparecia.
// - `getAlertReports` (denuncias de um alerta): `.limit(100)`
//   na consulta — o mesmo corte de 100, na superficie de um
//   item so.
// - `getBlockedTerms`: `.limit(500)` — alem de 500 termos
//   bloqueados, o restante sumia da tela de moderacao sem
//   aviso (o termo continuava valendo no banco, invisivel
//   para quem administra a lista).
//
// O contrato novo: as quatro leituras paginam com `.range()`
// (ordem estavel com desempate por id) ate esgotar o
// conjunto — mesmo desenho das ondas 9/10b/11. Erro em
// qualquer pagina preserva a postura de erro de cada metodo
// (os helpers lancam e as listagens devolvem pagina vazia;
// getAlertReports/getBlockedTerms devolvem []) — nada de
// lista parcial disfarcada de completa.
//
// O fake emula a semantica do PostgREST sobre datasets em
// memoria — inclusive o teto padrao de 1000 linhas de uma
// consulta sem range/limit. Contra o servico antigo, os
// testes falham com os numeros do corte (100 por item, 500
// termos), nao por string.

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

function alertRow(id: number): Row {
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
    report_count: 0,
    under_review: true,
    created_at: "2026-01-01T00:00:00.000Z",
    updated_at: "2026-01-01T00:00:00.000Z",
    removed_at: null,
    removal_reason: null,
    author_profile: { display_name: "Autora", avatar_url: null },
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

function blockedTermRow(id: number): Row {
  return {
    id: `term-${String(id).padStart(5, "0")}`,
    term: `termo-${String(id).padStart(5, "0")}`,
    is_active: true,
    created_at: "2026-01-01T00:00:00.000Z",
    updated_at: "2026-01-01T00:00:00.000Z",
  };
}

function issueRow(id: number): Row {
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
    report_count: 0,
    under_review: true,
    removed_at: null,
    removal_reason: null,
    resolved_at: null,
    created_at: "2026-01-01T00:00:00.000Z",
    updated_at: "2026-01-01T00:00:00.000Z",
    author_profile: { display_name: "Autor", avatar_url: null },
  };
}

function issueReportRow(id: number, issueId: string, minute: number): Row {
  return {
    id: `irep-${String(id).padStart(5, "0")}`,
    issue_id: issueId,
    reason: "spam",
    created_at: isoAtMinute(minute),
    reporter_profile: { display_name: "Denunciante" },
  };
}

function seedAlertReports(alertId: string, count: number, startId: number) {
  const reports = store.tables.get("community_alert_reports") ?? [];
  for (let i = 0; i < count; i += 1) {
    reports.push(alertReportRow(startId + i, alertId, startId + i));
  }
  store.tables.set("community_alert_reports", reports);
}

function seedIssueReports(issueId: string, count: number, startId: number) {
  const reports = store.tables.get("community_issue_reports") ?? [];
  for (let i = 0; i < count; i += 1) {
    reports.push(issueReportRow(startId + i, issueId, startId + i));
  }
  store.tables.set("community_issue_reports", reports);
}

beforeEach(() => {
  store.tables = new Map();
  store.queries = 0;
  store.failAfterQueries = null;
});

describe("AdminCommunityAlertsService — denuncias e termos sem teto (onda 12)", () => {
  it("getAllAlerts anexa todas as denuncias de um alerta alem de 100", async () => {
    store.tables.set("community_alerts", [alertRow(1)]);
    seedAlertReports("alert-0001", 150, 0);

    const page = await adminCommunityAlertsService.getAllAlerts();

    expect(page.data).toHaveLength(1);
    expect(page.data[0].reports).toHaveLength(150);
  });

  it("getAllAlerts anexa o total alem do teto antigo de 2000 e de uma pagina", async () => {
    store.tables.set("community_alerts", [alertRow(1), alertRow(2), alertRow(3)]);
    seedAlertReports("alert-0001", 800, 0);
    seedAlertReports("alert-0002", 800, 10000);
    seedAlertReports("alert-0003", 800, 20000);

    const page = await adminCommunityAlertsService.getAllAlerts();

    expect(page.data).toHaveLength(3);
    for (const alert of page.data) {
      expect(alert.reports).toHaveLength(800);
    }
    const total = page.data.reduce(
      (sum, alert) => sum + (alert.reports?.length ?? 0),
      0,
    );
    expect(total).toBe(2400);
  });

  it("getAlertReports devolve todas as denuncias do alerta alem de 100", async () => {
    seedAlertReports("alert-0001", 150, 0);

    const reports = await adminCommunityAlertsService.getAlertReports("alert-0001");

    expect(reports).toHaveLength(150);
  });

  it("getBlockedTerms devolve todos os termos alem de 500", async () => {
    const terms: Row[] = [];
    for (let i = 1; i <= 2600; i += 1) terms.push(blockedTermRow(i));
    store.tables.set("alert_blocked_terms", terms);

    const result = await adminCommunityAlertsService.getBlockedTerms();

    expect(result).toHaveLength(2600);
    expect(result[0].term).toBe("termo-00001");
    expect(result[2599].term).toBe("termo-02600");
  });

  it("falha numa pagina de denuncias nao vira lista parcial: a listagem devolve pagina vazia", async () => {
    store.tables.set("community_alerts", [alertRow(1)]);
    seedAlertReports("alert-0001", 1500, 0);
    // Consulta 1 = pagina de alertas; 2 = 1a pagina de
    // denuncias (1000); 3 = 2a pagina de denuncias -> falha.
    store.failAfterQueries = 2;

    const page = await adminCommunityAlertsService.getAllAlerts();

    expect(page.data).toEqual([]);
    expect(page.total).toBe(0);
  });

  it("falha numa pagina de termos devolve lista vazia, nao os termos da 1a pagina", async () => {
    const terms: Row[] = [];
    for (let i = 1; i <= 1500; i += 1) terms.push(blockedTermRow(i));
    store.tables.set("alert_blocked_terms", terms);
    store.failAfterQueries = 1;

    const result = await adminCommunityAlertsService.getBlockedTerms();

    expect(result).toEqual([]);
  });

  it("conjunto vazio continua honesto: sem denuncia anexada e sem termo inventado", async () => {
    store.tables.set("community_alerts", [alertRow(1)]);

    const page = await adminCommunityAlertsService.getAllAlerts();
    expect(page.data[0].reports).toEqual([]);

    const terms = await adminCommunityAlertsService.getBlockedTerms();
    expect(terms).toEqual([]);
  });
});

describe("AdminCommunityIssuesService — denuncias sem teto (onda 12)", () => {
  it("getAllIssues anexa todas as denuncias alem de 100 por issue e de 2000 no total", async () => {
    store.tables.set("community_issues", [issueRow(1), issueRow(2), issueRow(3)]);
    seedIssueReports("issue-0001", 800, 0);
    seedIssueReports("issue-0002", 800, 10000);
    seedIssueReports("issue-0003", 800, 20000);

    const page = await adminCommunityIssuesService.getAllIssues();

    expect(page.data).toHaveLength(3);
    for (const issue of page.data) {
      expect(issue.reports).toHaveLength(800);
    }
    const total = page.data.reduce(
      (sum, issue) => sum + (issue.reports?.length ?? 0),
      0,
    );
    expect(total).toBe(2400);
  });

  it("getIssueReports devolve todas as denuncias da issue alem de 100", async () => {
    seedIssueReports("issue-0001", 150, 0);

    const reports = await adminCommunityIssuesService.getIssueReports("issue-0001");

    expect(reports).toHaveLength(150);
  });
});
