import { beforeEach, describe, expect, it, vi } from "vitest";

// Admin onda 9: os numeros derivados da tela de Interesse da
// Comunidade (AdminCommunityInterest) mentiam por janela com teto
// silencioso — a mesma familia das ondas 6 (atividade do dashboard)
// e 7 (metricas derivadas da janela retida):
//
// - getStats derivava `distinctCommunities` de uma AMOSTRA com
//   limit(1000) sem ordem: com mais de 1000 registros casando os
//   filtros, comunidades fora da amostra nao contavam — o cartao
//   "comunidades distintas" subcontava em silencio, enquanto os
//   demais numeros da mesma chamada vinham de count exato.
// - getCommunityBreakdown agregava as contagens por comunidade de
//   uma janela limit(2000) sem ordem: alem de 2000 registros, as
//   contagens saiam menores que o real, comunidades inteiras
//   sumiam do ranking e a ordem do top-N podia estar errada.
//
// O contrato novo: as duas leituras derivadas paginam (range com
// ordem estavel por id) ate esgotar o conjunto filtrado — numero
// derivado nunca nasce de janela com teto, como a onda 6b fez nas
// fontes por periodo do dashboard. O fake abaixo emula a semantica
// do PostgREST (filtros, ordem, range x limit, count exato) sobre
// um dataset em memoria, entao o teto antigo e o esgotamento novo
// sao provados de verdade, nao por string.

type Row = Record<string, unknown>;

type QueryPayload = {
  data: Row[] | null;
  error: { message?: string | null } | null;
  count?: number | null;
};

const dataset = vi.hoisted(() => ({ rows: [] as Row[] }));

class FakeBuilder implements PromiseLike<QueryPayload> {
  private filters: Array<(row: Row) => boolean> = [];
  private orders: Array<{ column: string; ascending: boolean }> = [];
  private rangeSpec: [number, number] | null = null;
  private limitValue: number | null = null;
  private head = false;
  private countExact = false;
  private columns = "*";

  select(columns?: string, options?: { count?: string; head?: boolean }) {
    this.columns = columns ?? "*";
    if (options?.count === "exact") this.countExact = true;
    if (options?.head) this.head = true;
    return this;
  }

  eq(column: string, value: unknown) {
    this.filters.push((row) => row[column] === value);
    return this;
  }

  or(_filter: string) {
    // O filtro de busca nao e exercitado por esta spec.
    return this;
  }

  ilike(column: string, pattern: string) {
    const prefix = String(pattern).replace(/%$/, "").toLowerCase();
    this.filters.push((row) =>
      String(row[column] ?? "")
        .toLowerCase()
        .startsWith(prefix),
    );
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

  update(_values: Record<string, unknown>) {
    return this;
  }

  private execute(): QueryPayload {
    const filtered = dataset.rows.filter((row) =>
      this.filters.every((matches) => matches(row)),
    );
    const total = filtered.length;

    if (this.head) {
      return { data: null, error: null, count: total };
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

    let sliced = sorted;
    if (this.rangeSpec) {
      sliced = sorted.slice(this.rangeSpec[0], this.rangeSpec[1] + 1);
    } else if (this.limitValue !== null) {
      sliced = sorted.slice(0, this.limitValue);
    }

    const projected = sliced.map((row) => {
      if (this.columns === "*") return { ...row };
      const out: Row = {};
      for (const column of this.columns.split(",").map((c) => c.trim())) {
        out[column] = row[column] ?? null;
      }
      return out;
    });

    return {
      data: projected,
      error: null,
      count: this.countExact ? total : null,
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

import { adminCommunityInterestService } from "../AdminCommunityInterestService";

function registration(id: number, slug: string, territory = "/ba/salvador"): Row {
  return {
    id: `00000000-0000-4000-8000-${String(id).padStart(12, "0")}`,
    community_id: null,
    community_slug: slug,
    territory_path: territory,
    full_name: `Pessoa ${id}`,
    email: null,
    phone: null,
    role: "morador",
    message: null,
    wants_updates: id % 2 === 0,
    source: null,
    user_agent: null,
    turnstile_verified: true,
    user_id: null,
    admin_status: "new",
    admin_notes: null,
    reviewed_at: null,
    reviewed_by: null,
    created_at: "2026-12-11T12:00:00.000Z",
    updated_at: "2026-12-11T12:00:00.000Z",
  };
}

beforeEach(() => {
  dataset.rows = [];
});

describe("AdminCommunityInterestService.getStats (onda 9)", () => {
  it("conta TODAS as comunidades distintas, nao so as da primeira janela de 1000", async () => {
    // 2600 registros: os 1000 primeiros usam 10 slugs; os 1600
    // restantes introduzem 40 slugs novos. A amostra antiga parava
    // nos 1000 e devolvia 10.
    for (let i = 0; i < 1000; i += 1) {
      dataset.rows.push(registration(i, `slug-${String(i % 10).padStart(2, "0")}`));
    }
    for (let i = 1000; i < 2600; i += 1) {
      dataset.rows.push(
        registration(i, `slug-${String(10 + ((i - 1000) % 40)).padStart(2, "0")}`),
      );
    }

    const stats = await adminCommunityInterestService.getStats();

    expect(stats.total).toBe(2600);
    expect(stats.last7d).toBe(2600);
    expect(stats.last30d).toBe(2600);
    expect(stats.wantsUpdates).toBe(1300);
    expect(stats.distinctCommunities).toBe(50);
  });

  it("nao perde a comunidade do registro 1001 (fronteira exata do teto antigo)", async () => {
    for (let i = 0; i < 1000; i += 1) {
      dataset.rows.push(registration(i, "slug-unica"));
    }
    dataset.rows.push(registration(1000, "slug-do-fim"));

    const stats = await adminCommunityInterestService.getStats();

    expect(stats.total).toBe(1001);
    expect(stats.distinctCommunities).toBe(2);
  });

  it("conjunto vazio devolve zeros honestos", async () => {
    const stats = await adminCommunityInterestService.getStats();

    expect(stats).toEqual({
      total: 0,
      last7d: 0,
      last30d: 0,
      distinctCommunities: 0,
      wantsUpdates: 0,
    });
  });
});

describe("AdminCommunityInterestService.getCommunityBreakdown (onda 9)", () => {
  it("agrega o conjunto inteiro: contagens exatas e nenhuma comunidade some", async () => {
    // 2600 registros: A x1900 + B x100 nos primeiros 2000;
    // A x100 + C x500 na cauda. A janela antiga devolvia
    // A=1900, B=100 e C nem aparecia.
    let id = 0;
    for (let i = 0; i < 1900; i += 1) dataset.rows.push(registration(id++, "comunidade-a"));
    for (let i = 0; i < 100; i += 1) dataset.rows.push(registration(id++, "comunidade-b"));
    for (let i = 0; i < 100; i += 1) dataset.rows.push(registration(id++, "comunidade-a"));
    for (let i = 0; i < 500; i += 1) dataset.rows.push(registration(id++, "comunidade-c"));

    const breakdown = await adminCommunityInterestService.getCommunityBreakdown({}, 10);

    expect(breakdown).toEqual([
      { community_slug: "comunidade-a", territory_path: "/ba/salvador", count: 2000 },
      { community_slug: "comunidade-c", territory_path: "/ba/salvador", count: 500 },
      { community_slug: "comunidade-b", territory_path: "/ba/salvador", count: 100 },
    ]);
  });

  it("respeita o limite do ranking sobre as contagens exatas", async () => {
    let id = 0;
    for (let i = 0; i < 30; i += 1) dataset.rows.push(registration(id++, "comunidade-a"));
    for (let i = 0; i < 20; i += 1) dataset.rows.push(registration(id++, "comunidade-b"));
    for (let i = 0; i < 10; i += 1) dataset.rows.push(registration(id++, "comunidade-c"));

    const breakdown = await adminCommunityInterestService.getCommunityBreakdown({}, 2);

    expect(breakdown.map((row) => row.community_slug)).toEqual([
      "comunidade-a",
      "comunidade-b",
    ]);
  });

  it("os filtros valem tambem para a agregacao exaustiva", async () => {
    let id = 0;
    for (let i = 0; i < 5; i += 1) {
      dataset.rows.push(registration(id++, "comunidade-a", "/ba/salvador/nordeste"));
    }
    for (let i = 0; i < 7; i += 1) {
      dataset.rows.push(registration(id++, "comunidade-b", "/ba/salvador/pituba"));
    }

    const breakdown = await adminCommunityInterestService.getCommunityBreakdown(
      { territoryPath: "/ba/salvador/nordeste" },
      10,
    );

    expect(breakdown).toEqual([
      {
        community_slug: "comunidade-a",
        territory_path: "/ba/salvador/nordeste",
        count: 5,
      },
    ]);
  });
});
