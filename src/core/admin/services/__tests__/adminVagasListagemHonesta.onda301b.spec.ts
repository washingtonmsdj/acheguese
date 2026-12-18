import { beforeEach, describe, expect, it, vi } from "vitest";

// Onda 301B — irmao nao coberto de 292B (mutations/expirando) e
// 297B/300B (eventos): a listagem admin de vagas
// (AdminVagasService.getAllVagas) mascarava falha/entrada
// invalida como resultado legitimo:
// - busca sem caractere pesquisavel saneava para filtro nulo e
//   a consulta saia SEM filtro: todas as vagas exibidas como
//   resultado da busca, com acoes sobre vagas fora do termo;
// - data/count ausentes viravam lista vazia / "Total: 0";
// - pagina/limite invalidos montavam range quebrado ou
//   truncamento silencioso (>1000); filtro nao-canonico no eq
//   devolvia vazio como se nao houvesse vaga;
// - fetchAllVagaRows tratava data nula como conjunto vazio
//   (stats zeradas inventadas).

type Payload = {
  data: unknown;
  error: { message: string } | null;
  count?: number | null;
};

const state = vi.hoisted(() => ({
  payload: { data: [], error: null, count: 0 } as Payload,
  queries: 0,
  orFilters: [] as string[],
  ranges: [] as Array<[number, number]>,
}));

class FakeBuilder implements PromiseLike<Payload> {
  select() {
    return this;
  }
  update() {
    return this;
  }
  eq() {
    return this;
  }
  neq() {
    return this;
  }
  in() {
    return this;
  }
  or(filter: string) {
    state.orFilters.push(filter);
    return this;
  }
  not() {
    return this;
  }
  gte() {
    return this;
  }
  lte() {
    return this;
  }
  order() {
    return this;
  }
  range(from: number, to: number) {
    state.ranges.push([from, to]);
    return this;
  }
  then<TResult1 = Payload, TResult2 = never>(
    onfulfilled?: ((value: Payload) => TResult1 | PromiseLike<TResult1>) | null,
    onrejected?: ((reason: unknown) => TResult2 | PromiseLike<TResult2>) | null,
  ): Promise<TResult1 | TResult2> {
    state.queries += 1;
    return Promise.resolve(state.payload).then(onfulfilled, onrejected);
  }
}

vi.mock("@/integrations/supabase", () => ({
  supabase: { from: () => new FakeBuilder() },
}));

vi.mock("@/shared/utils/logger", () => ({
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() },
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

function vagaRow(id: string) {
  return {
    id,
    titulo: "Atendente",
    empresa: "Loja",
    empresa_nome: "Loja",
    descricao: "Descricao",
    location_id: "loc-1",
    contrato: "CLT",
    modalidade: "presencial",
    nivel: "junior",
    tags: [],
    beneficios: [],
    status: "published",
    urgencia: "normal",
    highlight_type: "none",
    created_at: "2026-12-01T00:00:00.000Z",
    updated_at: "2026-12-01T00:00:00.000Z",
  };
}

beforeEach(() => {
  state.payload = { data: [], error: null, count: 0 };
  state.queries = 0;
  state.orFilters = [];
  state.ranges = [];
});

describe("AdminVagasService.getAllVagas — honestidade (onda 301B)", () => {
  it.each(["___", "%%%", ";--"])(
    "busca impesquisavel %s = vazio honesto sem consultar",
    async (search) => {
      const result = await AdminVagasService.getAllVagas({ search });
      expect(result).toEqual({
        data: [],
        count: 0,
        page: 1,
        limit: 20,
        totalPages: 0,
      });
      expect(state.queries).toBe(0);
    },
  );

  it("busca pesquisavel aplica o filtro or", async () => {
    state.payload = { data: [vagaRow("v1")], error: null, count: 1 };
    const result = await AdminVagasService.getAllVagas({ search: "atendente" });
    expect(state.orFilters).toHaveLength(1);
    expect(result.count).toBe(1);
    expect(result.data[0]?.id).toBe("v1");
  });

  it.each([
    [{ page: 0 }],
    [{ page: -1 }],
    [{ page: 1.5 }],
    [{ page: Number.NaN }],
    [{ limit: 0 }],
    [{ limit: -5 }],
    [{ limit: 2.5 }],
    [{ limit: 1001 }],
    [{ status: "publicada" }],
    [{ contrato: "clt" }],
    [{ modalidade: "hibrida" }],
    [{ nivel: "pleno " }],
    [{ urgente: "sim" }],
    [{ destaque: 1 }],
  ])("parametro invalido %o lanca sem consultar", async (params) => {
    await expect(
      AdminVagasService.getAllVagas(params as never),
    ).rejects.toThrow(/invalido|invalida/);
    expect(state.queries).toBe(0);
  });

  it("data ausente sem erro lanca, nao vira lista vazia", async () => {
    state.payload = { data: null, error: null, count: 0 };
    await expect(AdminVagasService.getAllVagas()).rejects.toThrow(
      /resposta sem linhas/,
    );
  });

  it.each([
    [{ data: [], error: null, count: null }],
    [{ data: [vagaRow("v1")], error: null, count: null }],
    [{ data: [], error: null, count: -1 }],
    [{ data: [], error: null, count: 1.5 }],
    // count menor que as linhas da pagina: total impossivel.
    [{ data: [vagaRow("v1"), vagaRow("v2")], error: null, count: 1 }],
  ])("count exato ausente/invalido %o lanca", async (payload) => {
    state.payload = payload as Payload;
    await expect(AdminVagasService.getAllVagas()).rejects.toThrow(/count exato/);
  });

  it("vazio/zero honesto e paginacao valida preservados", async () => {
    const empty = await AdminVagasService.getAllVagas({ page: 3, limit: 20 });
    expect(empty).toEqual({
      data: [],
      count: 0,
      page: 3,
      limit: 20,
      totalPages: 0,
    });
    expect(state.ranges).toEqual([[40, 59]]);

    state.payload = { data: [vagaRow("v9")], error: null, count: 41 };
    const page = await AdminVagasService.getAllVagas({
      page: 3,
      limit: 20,
      status: "published",
      contrato: "CLT",
    });
    expect(page.totalPages).toBe(3);
    expect(page.data[0]?.id).toBe("v9");
  });

  it("getStats: data nula sem erro lanca, nao zera os cartoes", async () => {
    state.payload = { data: null, error: null, count: null };
    await expect(AdminVagasService.getStats()).rejects.toThrow(
      /falha ao ler as vagas/,
    );
  });
});
