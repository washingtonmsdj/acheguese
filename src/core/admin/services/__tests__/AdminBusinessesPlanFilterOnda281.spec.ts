import { beforeEach, describe, expect, it, vi } from "vitest";

// Onda 281 (admin/empresas): o filtro de plano da tela era ignorado —
// `listBusinesses` recebia `plan_tier` mas nunca o aplicava (o plano e
// derivado da assinatura ativa, nao coluna de business_data), entao
// "Pro"/"Free"/"Delivery" devolviam a lista inteira. E erro de leitura
// das consultas aninhadas virava dado falso: assinatura ilegivel virava
// plano 'free' e pedidos ilegiveis viravam 0 pedidos/receita.
//
// Contrato provado aqui, sobre fake que emula eq/in/ilike/order/limit/
// maybeSingle do PostgREST:
// - filtro aplicado sobre o plano derivado (sem assinatura ativa = free,
//   inclusive assinatura cancelada nao conta);
// - limit conta linhas ja filtradas, nao candidatas pre-filtro;
// - erro em qualquer leitura (empresas, assinatura, pedidos) devolve
//   { data: null, error } — erro nao e lista vazia nem numero zero.

type Row = Record<string, unknown>;

const state = vi.hoisted(() => ({
  tables: {} as Record<string, Row[]>,
  errors: {} as Record<string, string | null>,
}));

class FakeBuilder implements PromiseLike<{
  data: Row[] | null;
  error: { message: string } | null;
}> {
  private filters: Array<(row: Row) => boolean> = [];
  private orderSpec: { column: string; ascending: boolean } | null = null;
  private limitValue: number | null = null;

  constructor(private readonly table: string) {}

  select() {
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

  ilike(column: string, pattern: string) {
    const term = pattern.replace(/%/g, "").toLowerCase();
    this.filters.push((row) =>
      String(row[column] ?? "").toLowerCase().includes(term),
    );
    return this;
  }

  or() {
    return this;
  }

  order(column: string, options?: { ascending: boolean }) {
    this.orderSpec = { column, ascending: options?.ascending !== false };
    return this;
  }

  limit(count: number) {
    this.limitValue = count;
    return this;
  }

  private execute(): { data: Row[] | null; error: { message: string } | null } {
    const errorMessage = state.errors[this.table];
    if (errorMessage) return { data: null, error: { message: errorMessage } };

    let rows = (state.tables[this.table] ?? []).filter((row) =>
      this.filters.every((matches) => matches(row)),
    );
    if (this.orderSpec) {
      const { column, ascending } = this.orderSpec;
      rows = [...rows].sort((a, b) => {
        const cmp = String(a[column] ?? "").localeCompare(
          String(b[column] ?? ""),
        );
        return ascending ? cmp : -cmp;
      });
    }
    if (this.limitValue !== null) rows = rows.slice(0, this.limitValue);
    return { data: rows, error: null };
  }

  async maybeSingle() {
    const { data, error } = this.execute();
    return { data: data?.[0] ?? null, error };
  }

  then<TResult1, TResult2>(
    onfulfilled?: (value: {
      data: Row[] | null;
      error: { message: string } | null;
    }) => TResult1 | PromiseLike<TResult1>,
    onrejected?: (reason: unknown) => TResult2 | PromiseLike<TResult2>,
  ): Promise<TResult1 | TResult2> {
    return Promise.resolve(this.execute()).then(onfulfilled, onrejected);
  }
}

vi.mock("@/integrations/supabase", () => ({
  supabase: { from: (table: string) => new FakeBuilder(table) },
}));

vi.mock("@/shared/utils/logger", () => ({
  logger: { error: vi.fn(), warn: vi.fn(), info: vi.fn(), debug: vi.fn() },
}));

vi.mock("@/core/profiles/services/ProfileService", () => ({
  profileService: {},
}));

vi.mock("@/core/admin/services/AdminMotoboyReadService", () => ({
  AdminMotoboyReadService: {
    countDeliveredBySource: vi.fn(async () => 0),
    countDeliveredTotal: vi.fn(async () => 0),
  },
}));

vi.mock("@/core/business/services/BusinessService", () => ({
  BusinessService: {},
}));

vi.mock("@/core/analytics/AnalyticsService", () => ({
  AnalyticsService: { getMetrics: vi.fn(async () => ({ data: null, error: null })) },
}));

import { AdminService } from "../AdminService";

function business(id: string, createdAt: string): Row {
  return {
    id,
    profile_id: `profile-${id}`,
    business_name: `Empresa ${id}`,
    slug: id,
    status: "active",
    created_at: createdAt,
  };
}

function subscription(businessId: string, planCode: string, status = "active"): Row {
  return {
    business_id: businessId,
    subscription_scope: "business",
    status_v2: status,
    plan_code: planCode,
    updated_at: "2026-01-01T00:00:00Z",
  };
}

beforeEach(() => {
  state.errors = {};
  state.tables = {
    business_data: [
      business("b-sem-assinatura", "2026-01-05T00:00:00Z"),
      business("b-pro", "2026-01-04T00:00:00Z"),
      business("b-pro-2", "2026-01-03T00:00:00Z"),
      business("b-delivery", "2026-01-02T00:00:00Z"),
      business("b-free-explicito", "2026-01-01T00:00:00Z"),
    ],
    user_subscriptions: [
      // Cancelada nao conta: sem assinatura ativa o plano derivado e free.
      subscription("b-sem-assinatura", "pro", "cancelled"),
      subscription("b-pro", "pro"),
      subscription("b-pro-2", "pro", "trialing"),
      subscription("b-delivery", "delivery"),
      subscription("b-free-explicito", "free"),
    ],
    orders: [
      {
        merchant_profile_id: "profile-b-pro",
        order_total: 10,
        logistics_status: "delivered",
      },
      {
        merchant_profile_id: "profile-b-pro",
        order_total: 99,
        logistics_status: "pending",
      },
    ],
  };
});

describe("AdminService.listBusinesses — filtro de plano (onda 281)", () => {
  it("plan_tier=pro devolve somente empresas pro", async () => {
    const result = await AdminService.listBusinesses({ plan_tier: "pro" });

    expect(result.error).toBeNull();
    expect(result.data?.map((b) => b.id)).toEqual(["b-pro", "b-pro-2"]);
    expect(result.data?.every((b) => b.plan_tier === "pro")).toBe(true);
    expect(result.data?.[0]).toMatchObject({ total_orders: 1, total_revenue: 10 });
  });

  it("plan_tier=free inclui sem assinatura ativa e free explicito", async () => {
    const result = await AdminService.listBusinesses({ plan_tier: "free" });

    expect(result.error).toBeNull();
    expect(result.data?.map((b) => b.id)).toEqual([
      "b-sem-assinatura",
      "b-free-explicito",
    ]);
  });

  it("limit conta linhas ja filtradas, nao candidatas pre-filtro", async () => {
    // A candidata mais recente e free: limit na consulta devolveria []
    // para o filtro pro. O limit tem de incidir apos o filtro.
    const result = await AdminService.listBusinesses({
      plan_tier: "pro",
      limit: 1,
    });

    expect(result.error).toBeNull();
    expect(result.data?.map((b) => b.id)).toEqual(["b-pro"]);
  });

  it("sem filtro de plano devolve todas", async () => {
    const result = await AdminService.listBusinesses();

    expect(result.error).toBeNull();
    expect(result.data).toHaveLength(5);
  });

  it("erro ao ler empresas nao vira lista vazia", async () => {
    state.errors.business_data = "falha ao ler empresas";

    const result = await AdminService.listBusinesses({ plan_tier: "pro" });

    expect(result.data).toBeNull();
    expect(result.error).toContain("falha ao ler empresas");
  });

  it("erro ao ler assinatura nao vira plano free", async () => {
    state.errors.user_subscriptions = "falha ao ler assinatura";

    const result = await AdminService.listBusinesses({ plan_tier: "free" });

    expect(result.data).toBeNull();
    expect(result.error).toContain("falha ao ler assinatura");
  });

  it("erro ao ler pedidos nao vira zero pedidos/receita", async () => {
    state.errors.orders = "falha ao ler pedidos";

    const result = await AdminService.listBusinesses();

    expect(result.data).toBeNull();
    expect(result.error).toContain("falha ao ler pedidos");
  });
});
