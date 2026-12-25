import { beforeEach, describe, expect, it, vi } from "vitest";

// Onda 296A (admin-painel): erro de leitura em Interesse da
// Comunidade virava vazio/zero inventado — list devolvia
// {items:[],total:0}, countWith devolvia 0 e fetchAllMatchingRows
// devolvia null (distinctCommunities=0, breakdown=[]). A pagina
// ignorava `error` das tres queries e afirmava "0 registro(s)".
// Contrato novo: qualquer falha (ou count exato ausente) propaga;
// zero/vazio so quando a leitura confirma.

type Row = Record<string, unknown>;
type Payload = {
  data: Row[] | null;
  error: { message: string } | null;
  count?: number | null;
};

const state = vi.hoisted(() => ({
  mode: "ok" as "ok" | "fail-all" | "fail-head" | "fail-page-2" | "count-null",
  rows: [] as Row[],
}));

class FakeBuilder implements PromiseLike<Payload> {
  private head = false;
  private countExact = false;
  private rangeFrom = 0;
  private columns = "*";

  select(columns?: string, options?: { count?: string; head?: boolean }) {
    this.columns = columns ?? "*";
    if (options?.count === "exact") this.countExact = true;
    if (options?.head) this.head = true;
    return this;
  }
  eq() { return this; }
  or() { return this; }
  ilike() { return this; }
  gte() { return this; }
  lte() { return this; }
  order() { return this; }
  range(from: number) { this.rangeFrom = from; return this; }
  limit() { return this; }
  update() { return this; }

  private execute(): Payload {
    if (state.mode === "fail-all") {
      return { data: null, error: { message: "falha simulada" }, count: null };
    }
    if (state.mode === "fail-head" && this.head) {
      return { data: null, error: { message: "count falhou" }, count: null };
    }
    if (state.mode === "fail-page-2" && this.rangeFrom >= 1000) {
      return { data: null, error: { message: "pagina 2 falhou" }, count: null };
    }
    const total = state.rows.length;
    if (this.head) {
      return {
        data: null,
        error: null,
        count: state.mode === "count-null" ? null : total,
      };
    }
    const page = state.rows.slice(this.rangeFrom, this.rangeFrom + 1000);
    const projected = page.map((row) => {
      if (this.columns === "*") return { ...row };
      const out: Row = {};
      for (const c of this.columns.split(",").map((x) => x.trim())) {
        out[c] = row[c] ?? null;
      }
      return out;
    });
    return {
      data: projected,
      error: null,
      count: this.countExact
        ? state.mode === "count-null"
          ? null
          : total
        : null,
    };
  }

  then<TResult1 = Payload, TResult2 = never>(
    onfulfilled?: ((value: Payload) => TResult1 | PromiseLike<TResult1>) | null,
    onrejected?: ((reason: unknown) => TResult2 | PromiseLike<TResult2>) | null,
  ): Promise<TResult1 | TResult2> {
    return Promise.resolve(this.execute()).then(onfulfilled, onrejected);
  }
}

vi.mock("@/integrations/supabase", () => ({
  supabase: { from: () => new FakeBuilder() },
}));
vi.mock("@/shared/utils/logger", () => ({
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() },
}));

import { adminCommunityInterestService } from "../AdminCommunityInterestService";

function row(id: number, slug = "barra"): Row {
  return {
    id: `id-${id}`,
    community_slug: slug,
    territory_path: "BR/BA/Salvador/Barra",
    full_name: `Pessoa ${id}`,
    wants_updates: true,
    created_at: new Date().toISOString(),
  };
}

beforeEach(() => {
  state.mode = "ok";
  state.rows = [row(1), row(2, "pituba")];
});

describe("AdminCommunityInterestService erro honesto (onda 296A)", () => {
  it("list propaga erro em vez de lista vazia/total 0", async () => {
    state.mode = "fail-all";
    await expect(adminCommunityInterestService.list({})).rejects.toThrow(
      "falha simulada",
    );
  });

  it("list sem count exato rejeita (total desconhecido nao e zero)", async () => {
    state.mode = "count-null";
    await expect(adminCommunityInterestService.list({})).rejects.toThrow(
      /sem count exato/,
    );
  });

  it("list confirmada devolve itens e total reais (zero honesto incluido)", async () => {
    await expect(adminCommunityInterestService.list({})).resolves.toMatchObject({
      total: 2,
    });
    state.rows = [];
    await expect(adminCommunityInterestService.list({})).resolves.toMatchObject({
      items: [],
      total: 0,
    });
  });

  it("getStats propaga falha de contagem em vez de zeros", async () => {
    state.mode = "fail-head";
    await expect(adminCommunityInterestService.getStats()).rejects.toThrow(
      "count falhou",
    );
  });

  it("getStats propaga falha da agregacao exaustiva (pagina 2)", async () => {
    state.rows = Array.from({ length: 1500 }, (_, i) => row(i));
    state.mode = "fail-page-2";
    await expect(adminCommunityInterestService.getStats()).rejects.toThrow(
      "pagina 2 falhou",
    );
  });

  it("getCommunityBreakdown propaga erro em vez de []", async () => {
    state.mode = "fail-all";
    await expect(
      adminCommunityInterestService.getCommunityBreakdown(),
    ).rejects.toThrow("falha simulada");
  });

  it("breakdown confirmado agrega de verdade", async () => {
    await expect(
      adminCommunityInterestService.getCommunityBreakdown(),
    ).resolves.toEqual([
      { community_slug: "barra", territory_path: "BR/BA/Salvador/Barra", count: 1 },
      { community_slug: "pituba", territory_path: "BR/BA/Salvador/Barra", count: 1 },
    ]);
  });
});
