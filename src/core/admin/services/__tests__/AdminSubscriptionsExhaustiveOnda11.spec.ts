import { beforeEach, describe, expect, it, vi } from "vitest";

// Admin onda 11: os numeros da tela de Assinaturas derivavam de
// consultas unicas sem paginacao — a mesma familia das ondas
// 6/7/9/10b, agora no AdminSubscriptionsService:
//
// - `getStats()` fazia um unico `.select("*")` sem range nem
//   ordem: o PostgREST devolve no maximo 1000 linhas por
//   requisicao, entao total/ativas/canceladas/byPlan/
//   totalRevenue/MRR/averageLifetime — os cartoes principais da
//   tela — eram calculados sobre uma janela silenciosa de ate
//   1000 assinaturas, um subconjunto arbitrario (sem ORDER BY).
// - `getChurnRate(meses)` idem: total/canceladas/taxa sobre a
//   janela truncada — a taxa exibida na aba de analytics mentia
//   nas duas direcoes conforme a mistura da janela.
// - `getRevenueByPeriod(inicio, fim)` idem: receita total/por
//   plano/por mes subcontada em silencio.
// - `getExpiringSubscriptions(dias)` (aba "expirando") tambem
//   era consulta unica: alem de 1000 vencimentos na janela, o
//   restante sumia da lista sem aviso.
//
// O contrato novo: as quatro leituras paginam com `.range()`
// (ordem estavel com desempate por id) ate esgotar o conjunto
// filtrado, pelo mesmo desenho das ondas 9/10b. Erro em
// qualquer pagina rejeita nos quatro metodos (onda 287A:
// churn/receita/expirando nao devolvem mais zeros/[] em erro)
// — nada de numero parcial disfarcado de total, erro != vazio.
//
// O fake emula a semantica do PostgREST sobre um dataset em
// memoria — inclusive o teto padrao de 1000 linhas de uma
// consulta sem range/limit, que e o que torna o defeito real
// provavel: contra o servico antigo, os testes de esgotamento
// falham com os numeros da janela, nao por string.

type Row = Record<string, unknown>;

type QueryPayload = {
  data: Row[] | null;
  error: { message?: string | null } | null;
  count?: number | null;
};

const POSTGREST_DEFAULT_MAX_ROWS = 1000;

const dataset = vi.hoisted(() => ({
  rows: [] as Row[],
  queries: 0,
  failAfterQueries: null as number | null,
}));

class FakeBuilder implements PromiseLike<QueryPayload> {
  private filters: Array<(row: Row) => boolean> = [];
  private orders: Array<{ column: string; ascending: boolean }> = [];
  private rangeSpec: [number, number] | null = null;
  private limitValue: number | null = null;
  private columns = "*";

  select(columns?: string) {
    this.columns = columns ?? "*";
    return this;
  }

  eq(column: string, value: unknown) {
    this.filters.push((row) => row[column] === value);
    return this;
  }

  not(column: string, operator: string, value: unknown) {
    if (operator === "is" && value === null) {
      this.filters.push((row) => row[column] !== null && row[column] !== undefined);
    }
    return this;
  }

  or(_filter: string) {
    // A busca textual nao e exercitada por esta spec.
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

  limit(count: number) {
    this.limitValue = count;
    return this;
  }

  private execute(): QueryPayload {
    dataset.queries += 1;
    if (
      dataset.failAfterQueries !== null &&
      dataset.queries > dataset.failAfterQueries
    ) {
      return { data: null, error: { message: "falha simulada" }, count: null };
    }

    const filtered = dataset.rows.filter((row) =>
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
      // Sem range/limit, o PostgREST aplica o teto padrao da
      // requisicao: e este corte que o servico antigo sofria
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
    from: () => new FakeBuilder(),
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

import { adminSubscriptionsService } from "../AdminSubscriptionsService";

function subscription(
  id: number,
  overrides: Partial<Row> = {},
): Row {
  return {
    id: `00000000-0000-4000-8000-${String(id).padStart(12, "0")}`,
    user_id: `user-${id}`,
    plan_code: "pro",
    plan_type: null,
    status_v2: "active",
    status: null,
    price_cents: 5000,
    amount_cents: null,
    current_period_start: "2026-01-01T00:00:00.000Z",
    started_at: "2026-01-01T00:00:00.000Z",
    current_period_end: null,
    expires_at: null,
    canceled_at: null,
    created_at: "2026-01-01T00:00:00.000Z",
    updated_at: "2026-01-01T00:00:00.000Z",
    user: null,
    ...overrides,
  };
}

beforeEach(() => {
  dataset.rows = [];
  dataset.queries = 0;
  dataset.failAfterQueries = null;
});

describe("AdminSubscriptionsService — esgotamento (onda 11)", () => {
  it("getStats conta o conjunto inteiro alem do teto de 1000", async () => {
    // As primeiras 1000 linhas sao todas ativas do plano pro:
    // na janela antiga, canceladas/byPlan/receita saiam todos
    // errados em silencio.
    const rows: Row[] = [];
    for (let i = 0; i < 2000; i += 1) rows.push(subscription(i));
    for (let i = 2000; i < 2600; i += 1) {
      rows.push(
        subscription(i, {
          plan_code: "free",
          status_v2: "canceled",
          price_cents: 0,
          canceled_at: "2026-01-11T00:00:00.000Z",
        }),
      );
    }
    dataset.rows = rows;

    const stats = await adminSubscriptionsService.getStats();

    expect(stats.total).toBe(2600);
    expect(stats.active).toBe(2000);
    expect(stats.cancelled).toBe(600);
    expect(stats.byPlan).toEqual({ pro: 2000, free: 600 });
    // Receita total: 2000 x R$ 50 (canceladas free custam 0).
    expect(stats.totalRevenue).toBe(100000);
    expect(stats.monthlyRecurringRevenue).toBe(100000);
  });

  it("getStats preserva a postura de erro quando uma pagina falha", async () => {
    const rows: Row[] = [];
    for (let i = 0; i < 1500; i += 1) rows.push(subscription(i));
    dataset.rows = rows;
    dataset.failAfterQueries = 1;

    await expect(adminSubscriptionsService.getStats()).rejects.toThrow();
  });

  it("getChurnRate calcula sobre o conjunto inteiro da janela", async () => {
    const recent = new Date(Date.now() - 10 * 24 * 60 * 60 * 1000).toISOString();
    const rows: Row[] = [];
    // Primeiras 1000: 100 canceladas (janela antiga diria 10%).
    for (let i = 0; i < 1000; i += 1) {
      rows.push(
        subscription(i, {
          created_at: recent,
          status_v2: i < 100 ? "canceled" : "active",
          canceled_at: i < 100 ? recent : null,
        }),
      );
    }
    // Ultimas 500: 200 canceladas.
    for (let i = 1000; i < 1500; i += 1) {
      rows.push(
        subscription(i, {
          created_at: recent,
          status_v2: i < 1200 ? "canceled" : "active",
          canceled_at: i < 1200 ? recent : null,
        }),
      );
    }
    dataset.rows = rows;

    const churn = await adminSubscriptionsService.getChurnRate(3);

    expect(churn.totalSubscriptions).toBe(1500);
    expect(churn.cancelledSubscriptions).toBe(300);
    expect(churn.churnRate).toBeCloseTo(20, 10);
  });

  it("getRevenueByPeriod soma o periodo inteiro alem do teto", async () => {
    const rows: Row[] = [];
    for (let i = 0; i < 1200; i += 1) {
      rows.push(
        subscription(i, {
          price_cents: 1000,
          created_at: "2026-03-15T00:00:00.000Z",
        }),
      );
    }
    dataset.rows = rows;

    const revenue = await adminSubscriptionsService.getRevenueByPeriod(
      "2026-01-01T00:00:00.000Z",
      "2026-12-31T23:59:59.999Z",
    );

    expect(revenue.total).toBe(12000);
    expect(revenue.byPlan).toEqual({ pro: 12000 });
    expect(revenue.byMonth).toEqual({ "2026-03": 12000 });
  });

  it("getExpiringSubscriptions lista todos os vencimentos da janela", async () => {
    const inThreeDays = new Date(Date.now() + 3 * 24 * 60 * 60 * 1000).toISOString();
    const rows: Row[] = [];
    for (let i = 0; i < 1100; i += 1) {
      rows.push(subscription(i, { current_period_end: inThreeDays }));
    }
    dataset.rows = rows;

    const expiring = await adminSubscriptionsService.getExpiringSubscriptions(7);

    expect(expiring).toHaveLength(1100);
  });

  it("erro rejeita em churn/receita/expirando: erro nao vira zero nem vazio", async () => {
    dataset.rows = [subscription(1)];
    dataset.failAfterQueries = 0;

    await expect(adminSubscriptionsService.getChurnRate(3)).rejects.toThrow();
    await expect(
      adminSubscriptionsService.getRevenueByPeriod(
        "2026-01-01T00:00:00.000Z",
        "2026-12-31T23:59:59.999Z",
      ),
    ).rejects.toThrow();
    await expect(
      adminSubscriptionsService.getExpiringSubscriptions(7),
    ).rejects.toThrow();
  });

  it("conjunto vazio continua honesto: zeros, sem numero inventado", async () => {
    const stats = await adminSubscriptionsService.getStats();
    expect(stats.total).toBe(0);
    expect(stats.totalRevenue).toBe(0);

    const churn = await adminSubscriptionsService.getChurnRate(3);
    expect(churn).toEqual({
      churnRate: 0,
      totalSubscriptions: 0,
      cancelledSubscriptions: 0,
    });
  });
});
