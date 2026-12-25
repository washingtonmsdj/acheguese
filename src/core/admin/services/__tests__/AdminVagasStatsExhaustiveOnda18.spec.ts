import { beforeEach, describe, expect, it, vi } from "vitest";

// Admin onda 18: os numeros da tela de Vagas do admin derivavam
// de consultas unicas sem paginacao — a mesma familia das ondas
// 6/7/9/10b/11/12/13/14/15/16, agora no AdminVagasService, que
// nenhuma onda anterior tinha auditado:
//
// - `getStats()` fazia um unico `.select("status, urgencia,
//   highlight_type, contrato, modalidade, nivel")` sem range nem
//   ordem: o PostgREST devolve no maximo 1000 linhas por
//   requisicao, entao total, contagens por status, urgentes,
//   destaques e as quebras por contrato/modalidade/nivel — os
//   cartoes da tela AdminVagas — eram calculados sobre uma
//   janela silenciosa de ate 1000 vagas, um subconjunto
//   arbitrario (sem ORDER BY).
// - `getVagasExpirando(dias)` idem: consulta unica ordenada
//   mas sem range — alem de 1000 vagas vencendo na janela, o
//   restante sumia da lista em silencio.
//
// O contrato novo: as duas leituras paginam com `.range()`
// (ordem estavel com desempate por id) ate esgotar o conjunto
// filtrado, pelo mesmo desenho das ondas 9/10b/11. Erro em
// qualquer pagina lanca nos dois metodos (onda 292B aposentou
// o [] de getVagasExpirando: erro nao e lista vazia) — nada de
// numero/lista parcial disfarcado de total.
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
  private columns = "*";

  select(columns?: string) {
    this.columns = columns ?? "*";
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

  or(_filter: string) {
    // A busca textual nao e exercitada por esta spec.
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

    return { data: projected, error: null, count: projected.length };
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

vi.mock(
  "@/core/work-opportunities/services/VagaPublicationDistributionService",
  () => ({
    VagaPublicationDistributionService: {
      distributePublishedVaga: vi.fn(async () => undefined),
    },
  }),
);

import { AdminVagasService } from "../AdminVagasService";

function vaga(id: number, overrides: Partial<Row> = {}): Row {
  return {
    id: `00000000-0000-4000-8000-${String(id).padStart(12, "0")}`,
    titulo: `Vaga ${id}`,
    empresa: "Empresa",
    empresa_nome: "Empresa",
    descricao: "Descricao",
    location_id: "loc-1",
    location: null,
    contrato: "CLT",
    modalidade: "presencial",
    nivel: "junior",
    tags: [],
    beneficios: [],
    status: "published",
    urgencia: "normal",
    highlight_type: "none",
    destaque: false,
    created_at: "2026-01-01T00:00:00.000Z",
    updated_at: "2026-01-01T00:00:00.000Z",
    published_at: "2026-01-01T00:00:00.000Z",
    expires_at: null,
    ...overrides,
  };
}

beforeEach(() => {
  dataset.rows = [];
  dataset.queries = 0;
  dataset.failAfterQueries = null;
});

describe("AdminVagasService.getStats — esgotamento (onda 18)", () => {
  it("conta o conjunto inteiro alem do teto de 1000 do PostgREST", async () => {
    // 2600 vagas: 2000 published, 600 draft; 300 urgentes;
    // 150 destaques; quebras conhecidas.
    for (let i = 0; i < 2600; i += 1) {
      dataset.rows.push(
        vaga(i, {
          status: i < 2000 ? "published" : "draft",
          urgencia: i < 300 ? "urgente" : "normal",
          highlight_type: i < 150 ? "premium" : "none",
          contrato: i < 1300 ? "CLT" : "PJ",
          modalidade: i < 2600 - 700 ? "presencial" : "remoto",
          nivel: "junior",
        }),
      );
    }

    const stats = await AdminVagasService.getStats();

    expect(stats.total).toBe(2600);
    expect(stats.published).toBe(2000);
    expect(stats.draft).toBe(600);
    expect(stats.urgentes).toBe(300);
    expect(stats.destaques).toBe(150);
    expect(stats.byContrato).toEqual({ CLT: 1300, PJ: 1300 });
    expect(stats.byModalidade).toEqual({ presencial: 1900, remoto: 700 });
    expect(stats.byNivel).toEqual({ junior: 2600 });
  });

  it("conjunto vazio devolve zeros, sem lancar", async () => {
    const stats = await AdminVagasService.getStats();
    expect(stats.total).toBe(0);
    expect(stats.published).toBe(0);
    expect(stats.byContrato).toEqual({});
  });

  it("erro na segunda pagina lanca — nenhum total parcial", async () => {
    for (let i = 0; i < 1500; i += 1) dataset.rows.push(vaga(i));
    dataset.failAfterQueries = 1;

    await expect(AdminVagasService.getStats()).rejects.toBeTruthy();
  });

  it("status desconhecido cai no default draft, como o mapper sempre fez", async () => {
    dataset.rows.push(vaga(1, { status: "desconhecido" }));
    dataset.rows.push(vaga(2, { status: null }));

    const stats = await AdminVagasService.getStats();
    expect(stats.total).toBe(2);
    expect(stats.draft).toBe(2);
  });
});

describe("AdminVagasService.getVagasExpirando — esgotamento (onda 18)", () => {
  it("lista todas as vagas vencendo na janela, alem de 1000", async () => {
    const soon = new Date(Date.now() + 2 * 24 * 3600 * 1000).toISOString();
    for (let i = 0; i < 1500; i += 1) {
      dataset.rows.push(vaga(i, { status: "published", expires_at: soon }));
    }
    // Fora da janela / fora do status: nao entram.
    dataset.rows.push(vaga(9001, { status: "draft", expires_at: soon }));
    dataset.rows.push(
      vaga(9002, {
        status: "published",
        expires_at: new Date(Date.now() + 90 * 24 * 3600 * 1000).toISOString(),
      }),
    );
    dataset.rows.push(vaga(9003, { status: "published", expires_at: null }));

    const expiring = await AdminVagasService.getVagasExpirando(7);
    expect(expiring).toHaveLength(1500);
  });

  it("erro na segunda pagina lanca — nenhuma lista parcial nem vazia fingida", async () => {
    const soon = new Date(Date.now() + 2 * 24 * 3600 * 1000).toISOString();
    for (let i = 0; i < 1500; i += 1) {
      dataset.rows.push(vaga(i, { status: "published", expires_at: soon }));
    }
    dataset.failAfterQueries = 1;

    await expect(AdminVagasService.getVagasExpirando(7)).rejects.toThrow(
      /falha ao ler as vagas/,
    );
  });
});
