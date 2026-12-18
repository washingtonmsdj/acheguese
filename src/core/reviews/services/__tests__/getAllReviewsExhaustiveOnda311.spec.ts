// Onda 311A — admin-usuarios: fila de avaliações (AdminServicos)
// exaustiva, sem truncar em 100, com ack de leitura conferido.
import { beforeEach, describe, expect, it, vi } from "vitest";

type Page = { data: unknown; error: unknown };

const state = vi.hoisted(() => ({
  pages: [] as Page[],
  orFilters: [] as string[],
  limits: [] as number[],
  fromCalls: 0,
}));

vi.mock("@/integrations/supabase", () => ({
  supabase: {
    from: () => {
      state.fromCalls += 1;
      const page = state.pages.shift() ?? { data: [], error: null };
      const builder: Record<string, unknown> = {};
      for (const method of ["select", "eq", "order"]) {
        builder[method] = () => builder;
      }
      builder.limit = (value: number) => {
        state.limits.push(value);
        return builder;
      };
      builder.or = (filter: string) => {
        state.orFilters.push(filter);
        return builder;
      };
      builder.then = (
        resolve: (value: Page) => unknown,
        reject: (reason: unknown) => unknown,
      ) => Promise.resolve(page).then(resolve, reject);
      return builder;
    },
  },
}));

vi.mock("@/shared/utils/errorTracking", () => ({ trackError: vi.fn() }));
vi.mock("@/shared/utils/logger", () => ({
  logger: { error: vi.fn(), warn: vi.fn(), info: vi.fn(), debug: vi.fn() },
}));

import { getAllReviews } from "../reviews.queries";

const uuid = (n: number) =>
  `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;

function row(n: number, overrides: Record<string, unknown> = {}) {
  return {
    id: uuid(n),
    reviewed_profile_id: uuid(9000 + n),
    reviewer_profile_id: uuid(8000 + n),
    rating: 5,
    comment: "ok",
    review_type: "professional",
    status: "active",
    photos: [],
    business_response: null,
    business_response_at: null,
    order_id: null,
    helpful_count: 0,
    not_helpful_count: 0,
    // Decrescente com n crescente: n=1 é a mais recente.
    created_at: `2026-12-18T10:${String(59 - n).padStart(2, "0")}:00.000Z`,
    updated_at: "2026-12-18T10:00:00.000Z",
    ...overrides,
  };
}

beforeEach(() => {
  state.pages = [];
  state.orFilters = [];
  state.limits = [];
  state.fromCalls = 0;
});

describe("getAllReviews (onda 311A)", () => {
  it("pagina além do pageSize até a página curta, sem truncar", async () => {
    state.pages = [
      { data: [row(1), row(2)], error: null },
      { data: [row(3), row(4)], error: null },
      { data: [row(5)], error: null },
    ];
    const reviews = await getAllReviews("professional", 2);
    expect(reviews.map((r) => r.id)).toEqual([
      uuid(1),
      uuid(2),
      uuid(3),
      uuid(4),
      uuid(5),
    ]);
    expect(state.limits).toEqual([2, 2, 2]);
    expect(state.orFilters).toEqual([
      `created_at.lt.${row(2).created_at},and(created_at.eq.${row(2).created_at},id.lt.${uuid(2)})`,
      `created_at.lt.${row(4).created_at},and(created_at.eq.${row(4).created_at},id.lt.${uuid(4)})`,
    ]);
  });

  it("vazio provado devolve []", async () => {
    state.pages = [{ data: [], error: null }];
    await expect(getAllReviews("professional", 100)).resolves.toEqual([]);
  });

  it("página cheia seguida de vazia conclui sem inventar linha", async () => {
    state.pages = [
      { data: [row(1), row(2)], error: null },
      { data: [], error: null },
    ];
    await expect(getAllReviews("professional", 2)).resolves.toHaveLength(2);
  });

  it("erro em página seguinte propaga, não devolve parcial como fila", async () => {
    state.pages = [
      { data: [row(1), row(2)], error: null },
      { data: null, error: new Error("boom") },
    ];
    await expect(getAllReviews("professional", 2)).rejects.toThrow("boom");
  });

  it.each([
    ["payload null", null],
    ["payload objeto", { id: uuid(1) }],
    ["página maior que o comandado", [row(1), row(2), row(3)]],
    ["outro review_type", [row(1, { review_type: "business" })]],
    ["status não-ativo", [row(1, { status: "removed" })]],
    ["id inválido", [row(1, { id: "nao-uuid" })]],
    ["rating fora da faixa", [row(1, { rating: 9 })]],
    ["created_at inválido", [row(1, { created_at: "ontem" })]],
    ["duplicado na página", [row(1), row(1)]],
    ["fora da ordem keyset", [row(2), row(1)]],
  ])("ack divergente lança: %s", async (_label, data) => {
    state.pages = [{ data, error: null }];
    await expect(getAllReviews("professional", 2)).rejects.toThrow();
  });

  it("duplicado entre páginas lança", async () => {
    state.pages = [
      { data: [row(1), row(2)], error: null },
      { data: [row(2)], error: null },
    ];
    await expect(getAllReviews("professional", 2)).rejects.toThrow();
  });

  it.each([0, -1, 201, 1.5, Number.NaN])(
    "pageSize inválido (%s) rejeita antes de ler",
    async (pageSize) => {
      await expect(getAllReviews("professional", pageSize)).rejects.toThrow();
      expect(state.fromCalls).toBe(0);
    },
  );

  it("tipo desconhecido rejeita antes de ler", async () => {
    await expect(
      // @ts-expect-error tipo fora do contrato
      getAllReviews("outro", 100),
    ).rejects.toThrow();
    expect(state.fromCalls).toBe(0);
  });
});
