import { readFileSync } from "node:fs";
import { beforeEach, describe, expect, it, vi } from "vitest";

// Onda 294B — comentarios do anuncio sem truncamento silencioso e
// sem erro disfarcado de vazio.
// listByClassifiedId fazia select sem range: o PostgREST corta em
// 1000 linhas sem erro, entao num anuncio com mais de 1000
// comentarios os mais novos sumiam e a secao apresentava o
// subconjunto como total. E a secao nao renderizava o estado de
// erro da query: falha de leitura caia em comments=[] e virava
// "Ainda nao ha comentarios. Seja o primeiro a perguntar."
// Agora: leitura exaustiva paginada (mesmo padrao da onda 288B),
// erro em qualquer pagina lanca, e a secao mostra erro com retry.

const POSTGREST_CAP = 1000;

const db = vi.hoisted(() => {
  const state: {
    rows: unknown[];
    failOnRangeFrom: number | null;
    rangeCalls: Array<[number, number]>;
    orderCalls: string[];
  } = { rows: [], failOnRangeFrom: null, rangeCalls: [], orderCalls: [] };

  function makeBuilder() {
    let range: [number, number] | null = null;
    const builder: Record<string, unknown> = {};
    for (const method of ["select", "eq", "is"]) {
      builder[method] = () => builder;
    }
    builder.order = (column: string) => {
      state.orderCalls.push(column);
      return builder;
    };
    builder.range = (from: number, to: number) => {
      range = [from, to];
      state.rangeCalls.push([from, to]);
      return builder;
    };
    builder.then = (
      resolve: (value: { data: unknown; error: unknown }) => void,
    ) => {
      if (range && state.failOnRangeFrom === range[0]) {
        return resolve({
          data: null,
          error: { message: "page boom", code: "XX000" },
        });
      }
      // Simula o teto do PostgREST: sem range, no maximo 1000 linhas.
      const data = range
        ? state.rows.slice(
            range[0],
            Math.min(range[1] + 1, range[0] + POSTGREST_CAP),
          )
        : state.rows.slice(0, POSTGREST_CAP);
      return resolve({ data, error: null });
    };
    return builder;
  }

  return { state, from: vi.fn(() => makeBuilder()) };
});

vi.mock("@/integrations/supabase", () => ({ supabase: { from: db.from } }));
vi.mock("@/shared/utils/logger", () => ({
  logger: { error: vi.fn(), warn: vi.fn(), info: vi.fn() },
}));
vi.mock("@/core/trust", () => ({
  TrustIncidentService: { reportClassifiedComment: vi.fn() },
}));

import { classifiedCommentService } from "../ClassifiedCommentService";

function commentRow(index: number) {
  return {
    id: `comment-${String(index).padStart(5, "0")}`,
    classified_id: "ad-1",
    author_profile_id: "profile-1",
    content: `comentario ${index}`,
    created_at: "2026-12-18T00:00:00.000Z",
    updated_at: "2026-12-18T00:00:00.000Z",
    deleted_at: null,
    author: { id: "profile-1", name: "Morador", avatar_url: null },
  };
}

describe("classifiedCommentsHonesty onda294b — leitura exaustiva", () => {
  beforeEach(() => {
    db.state.rows = [];
    db.state.failOnRangeFrom = null;
    db.state.rangeCalls = [];
    db.state.orderCalls = [];
  });

  it("alem do teto do PostgREST, devolve todos os comentarios (os novos nao somem)", async () => {
    db.state.rows = Array.from({ length: 2500 }, (_, i) => commentRow(i));

    const comments = await classifiedCommentService.listByClassifiedId("ad-1");

    expect(comments).toHaveLength(2500);
    expect(comments[2499].content).toBe("comentario 2499");
    expect(db.state.rangeCalls).toEqual([
      [0, 999],
      [1000, 1999],
      [2000, 2999],
    ]);
  });

  it("ordem estavel entre paginas: created_at com desempate por id", async () => {
    db.state.rows = [commentRow(0)];

    await classifiedCommentService.listByClassifiedId("ad-1");

    expect(db.state.orderCalls).toEqual(["created_at", "id"]);
  });

  it("erro numa pagina posterior lanca — parcial nunca e apresentado como total", async () => {
    db.state.rows = Array.from({ length: 1500 }, (_, i) => commentRow(i));
    db.state.failOnRangeFrom = 1000;

    await expect(
      classifiedCommentService.listByClassifiedId("ad-1"),
    ).rejects.toMatchObject({ message: "page boom" });
  });

  it("vazio legitimo continua vazio, sem pagina extra", async () => {
    const comments = await classifiedCommentService.listByClassifiedId("ad-1");

    expect(comments).toEqual([]);
    expect(db.state.rangeCalls).toEqual([[0, 999]]);
  });

  it("linha sem texto provado continua fora da superficie (onda 28)", async () => {
    db.state.rows = [
      commentRow(0),
      { ...commentRow(1), content: "   " },
      commentRow(2),
    ];

    const comments = await classifiedCommentService.listByClassifiedId("ad-1");

    expect(comments.map((c) => c.id)).toEqual([
      "comment-00000",
      "comment-00002",
    ]);
  });
});

describe("classifiedCommentsHonesty onda294b — secao erro != vazio", () => {
  const sectionSource = readFileSync(
    "src/modules/classifieds/components/detail/ClassifiedCommentsSection.tsx",
    "utf8",
  );

  it("estado de erro da query e renderizado com retry", () => {
    expect(sectionSource).toContain("commentsQuery.isError");
    expect(sectionSource).toContain("Não foi possível carregar os comentários");
    expect(sectionSource).toContain("commentsQuery.refetch()");
  });

  it("mensagem de vazio so aparece sem erro", () => {
    const emptyIdx = sectionSource.indexOf("Ainda não há comentários");
    expect(emptyIdx).toBeGreaterThanOrEqual(0);
    const gate = sectionSource.slice(0, emptyIdx);
    expect(gate).toContain(
      "!commentsQuery.isLoading && !commentsQuery.isError && comments.length === 0",
    );
  });
});
