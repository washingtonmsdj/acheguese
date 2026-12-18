import { beforeEach, describe, expect, it, vi } from "vitest";

// Onda 323A (admin-usuarios): as denuncias anexadas a fila de
// moderacao de issues eram truncadas em silencio em
// `getReportsForIssues`: ids cortados em 100 (`.slice(0, 100)`),
// consulta unica com `.limit(2000)` e agrupamento descartando
// tudo alem da 100a denuncia de cada issue. Issue muito
// denunciada exibia 100 denuncias como se fossem todas; com a
// fila sob revisao exaustiva (288A), a issue 101+ aparecia sem
// nenhuma denuncia anexada.
//
// Contrato: ids em lotes, paginacao com `.range()` (ordem
// estavel com desempate por id) ate esgotar, sem teto por
// issue, denuncia duplicada nao conta duas vezes e denuncia
// de outra issue nunca e anexada ao alvo. Vazio so quando a
// leitura concluiu vazia.

type Row = Record<string, unknown>;

type QueryPayload = {
  data: Row[] | null;
  error: { message?: string | null } | null;
  count?: number | null;
};

const store = vi.hoisted(() => ({
  tables: new Map<string, Row[]>(),
  // Payload cru da tabela de denuncias (simula resposta
  // malformada do servidor, sem passar pelos filtros).
  rawReports: null as Row[] | null,
}));

class FakeBuilder implements PromiseLike<QueryPayload> {
  private filters: Array<(row: Row) => boolean> = [];
  private orders: Array<{ column: string; ascending: boolean }> = [];
  private rangeSpec: [number, number] | null = null;
  private limitValue: number | null = null;
  private countExact = false;

  constructor(private readonly table: string) {}

  select(_columns?: string, options?: { count?: "exact"; head?: boolean }) {
    this.countExact = options?.count === "exact";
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
    if (this.table === "community_issue_reports" && store.rawReports) {
      return { data: store.rawReports, error: null, count: null };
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
    const sliced = this.rangeSpec
      ? sorted.slice(this.rangeSpec[0], this.rangeSpec[1] + 1)
      : this.limitValue !== null
        ? sorted.slice(0, this.limitValue)
        : sorted.slice(0, 1000);
    return {
      data: sliced.map((row) => ({ ...row })),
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
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() },
}));

vi.mock("@/core/community-issues/services/CommunityIssueService", () => ({
  communityIssueService: {
    updateStatus: vi.fn(async () => true),
    updatePriority: vi.fn(async () => true),
    removeIssue: vi.fn(async () => true),
    clearUnderReview: vi.fn(async () => true),
  },
}));

import { adminCommunityIssuesService } from "../AdminCommunityIssuesService";

function isoAtMinute(minute: number): string {
  return new Date(Date.UTC(2026, 0, 1) + minute * 60000).toISOString();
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
    report_count: 0,
    under_review: true,
    removed_at: null,
    removal_reason: null,
    resolved_at: null,
    created_at: isoAtMinute(id),
    updated_at: isoAtMinute(id),
    author_profile: { display_name: "Autor", avatar_url: null },
  };
}

function reportRow(id: number, issueId: string): Row {
  return {
    id: `irep-${String(id).padStart(6, "0")}`,
    issue_id: issueId,
    reason: "spam",
    created_at: isoAtMinute(id),
    reporter_profile: { display_name: "Denunciante" },
  };
}

function seedReports(issueId: string, count: number, startId: number) {
  const reports = store.tables.get("community_issue_reports") ?? [];
  for (let i = 0; i < count; i += 1) {
    reports.push(reportRow(startId + i, issueId));
  }
  store.tables.set("community_issue_reports", reports);
}

beforeEach(() => {
  store.tables.clear();
  store.rawReports = null;
});

describe("AdminCommunityIssuesService — denuncias sem teto silencioso (onda 323A)", () => {
  it("getAllIssues anexa todas as denuncias alem de 100 por issue e de 2000 no total", async () => {
    store.tables.set("community_issues", [issueRow(1), issueRow(2), issueRow(3)]);
    seedReports("issue-0001", 800, 0);
    seedReports("issue-0002", 800, 10000);
    seedReports("issue-0003", 800, 20000);

    const page = await adminCommunityIssuesService.getAllIssues();

    expect(page.data).toHaveLength(3);
    for (const issue of page.data) {
      expect(issue.reports).toHaveLength(800);
    }
  });

  it("getIssueReports devolve todas as denuncias da issue alem de 100", async () => {
    seedReports("issue-0001", 150, 0);

    const reports = await adminCommunityIssuesService.getIssueReports("issue-0001");

    expect(reports).toHaveLength(150);
    expect(new Set(reports.map((r) => r.id)).size).toBe(150);
  });

  it("pagina de 100 issues anexa denuncias de todas, sem corte no total", async () => {
    const issues: Row[] = [];
    for (let i = 1; i <= 100; i += 1) {
      issues.push(issueRow(i));
      seedReports(`issue-${String(i).padStart(4, "0")}`, 30, i * 1000);
    }
    store.tables.set("community_issues", issues);

    const page = await adminCommunityIssuesService.getAllIssues({ limit: 100 });

    expect(page.data).toHaveLength(100);
    for (const issue of page.data) {
      expect(issue.reports).toHaveLength(30);
    }
  });

  it("denuncia duplicada nao conta duas vezes e de outra issue nao e anexada", async () => {
    store.rawReports = [
      reportRow(1, "issue-0001"),
      reportRow(1, "issue-0001"),
      reportRow(2, "issue-9999"),
      reportRow(3, "issue-0001"),
    ];

    const reports = await adminCommunityIssuesService.getIssueReports("issue-0001");

    expect(reports.map((r) => r.id)).toEqual(["irep-000001", "irep-000003"]);
  });

  it("issue sem denuncias continua vazia honesta", async () => {
    store.tables.set("community_issues", [issueRow(1)]);

    const page = await adminCommunityIssuesService.getAllIssues();

    expect(page.data[0].reports).toEqual([]);
    await expect(
      adminCommunityIssuesService.getIssueReports("issue-0001"),
    ).resolves.toEqual([]);
  });
});
