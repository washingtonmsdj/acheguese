import { beforeEach, describe, expect, it, vi } from "vitest";

// Admin onda 10b: o `exportAll` da tela de Interesse da Comunidade
// era o ultimo caminho da tela com teto silencioso — a mesma
// familia das ondas 6/7/9:
//
// - Uma unica consulta com `.limit(hardLimit)` (a tela passava
//   5000): com 5001+ registros casando os filtros, o CSV saia
//   incompleto e o toast declarava sucesso como se estivesse
//   completo. Sem total e sem flag, quem chamava nao tinha como
//   saber se o conjunto tinha 4900 ou 49000 registros.
// - A ordem era `created_at desc` sem desempate: entre registros
//   com o mesmo instante, nem a ordem era estavel.
//
// O contrato novo: o export pagina (range, ordem estavel
// created_at desc + id desc) ate esgotar o conjunto filtrado e
// devolve { items, total, truncated } — total e o count exato do
// filtro, entao a tela declara o numero real no toast. Um teto
// absoluto de seguranca continua existindo, mas volta como
// `truncated: true` explicito, nunca em silencio. Erro em
// qualquer pagina e falha honesta (rejeita): ou exporta tudo ou
// nao exporta nada — nada de export parcial disfarcado.
//
// O fake emula a semantica do PostgREST (filtros, ordem,
// range x limit, count exato) sobre um dataset em memoria, como
// a spec da onda 9, entao o teto antigo e o esgotamento novo sao
// provados de verdade, nao por string.

type Row = Record<string, unknown>;

type QueryPayload = {
  data: Row[] | null;
  error: { message?: string | null } | null;
  count?: number | null;
};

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

function registration(
  id: number,
  territory = "/ba/salvador",
  createdAt = "2026-12-11T12:00:00.000Z",
): Row {
  return {
    id: `00000000-0000-4000-8000-${String(id).padStart(12, "0")}`,
    community_id: null,
    community_slug: "comunidade-a",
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
    created_at: createdAt,
    updated_at: createdAt,
  };
}

function fill(count: number) {
  for (let i = 0; i < count; i += 1) {
    dataset.rows.push(registration(i));
  }
}

beforeEach(() => {
  dataset.rows = [];
  dataset.queries = 0;
  dataset.failAfterQueries = null;
});

describe("AdminCommunityInterestService.exportAll (onda 10b)", () => {
  it("exporta o conjunto inteiro de 2600 registros, sem teto", async () => {
    fill(2600);

    const result = await adminCommunityInterestService.exportAll({});

    expect(result.truncated).toBe(false);
    expect(result.total).toBe(2600);
    expect(result.items).toHaveLength(2600);
    const ids = new Set(result.items.map((row) => row.id));
    expect(ids.size).toBe(2600);
  });

  it("exporta 5200 registros — alem do teto silencioso antigo de 5000", async () => {
    fill(5200);

    const result = await adminCommunityInterestService.exportAll({});

    expect(result.truncated).toBe(false);
    expect(result.total).toBe(5200);
    expect(result.items).toHaveLength(5200);
  });

  it("teto de seguranca explicito volta como truncated, com o total real", async () => {
    fill(2600);

    const result = await adminCommunityInterestService.exportAll({}, 2500);

    expect(result.truncated).toBe(true);
    expect(result.total).toBe(2600);
    expect(result.items).toHaveLength(2500);
  });

  it("conjunto vazio devolve resultado vazio honesto", async () => {
    const result = await adminCommunityInterestService.exportAll({});

    expect(result).toEqual({ items: [], total: 0, truncated: false });
  });

  it("os filtros valem tambem para o export exaustivo", async () => {
    for (let i = 0; i < 1500; i += 1) {
      dataset.rows.push(registration(i, "/ba/salvador/nordeste"));
    }
    for (let i = 1500; i < 2600; i += 1) {
      dataset.rows.push(registration(i, "/ba/salvador/pituba"));
    }

    const result = await adminCommunityInterestService.exportAll({
      territoryPath: "/ba/salvador/nordeste",
    });

    expect(result.total).toBe(1500);
    expect(result.items).toHaveLength(1500);
    expect(
      result.items.every(
        (row) => row.territory_path === "/ba/salvador/nordeste",
      ),
    ).toBe(true);
  });

  it("ordem estavel: created_at desc, desempate por id desc", async () => {
    dataset.rows.push(registration(1, "/ba/salvador", "2026-12-10T10:00:00.000Z"));
    dataset.rows.push(registration(2, "/ba/salvador", "2026-12-11T10:00:00.000Z"));
    dataset.rows.push(registration(3, "/ba/salvador", "2026-12-11T10:00:00.000Z"));
    dataset.rows.push(registration(0, "/ba/salvador", "2026-12-09T10:00:00.000Z"));

    const result = await adminCommunityInterestService.exportAll({});

    expect(result.items.map((row) => row.id)).toEqual([
      "00000000-0000-4000-8000-000000000003",
      "00000000-0000-4000-8000-000000000002",
      "00000000-0000-4000-8000-000000000001",
      "00000000-0000-4000-8000-000000000000",
    ]);
  });

  it("erro numa pagina do meio e falha honesta: rejeita, sem export parcial", async () => {
    fill(2600);
    // A primeira pagina responde; a segunda falha.
    dataset.failAfterQueries = 1;

    await expect(
      adminCommunityInterestService.exportAll({}),
    ).rejects.toThrow();
  });
});
