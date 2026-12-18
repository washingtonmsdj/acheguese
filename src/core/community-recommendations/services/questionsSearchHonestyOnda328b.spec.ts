import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * Onda 328B — busca: lista de perguntas (Q&A/recomendações) fora do
 * fail-closed. `getQuestionsPage` já usa o SSOT buildSafeOrILikeFilter,
 * mas quando o termo informado é impesquisável ("%%%", "___") o SSOT
 * devolve null e o filtro era simplesmente omitido: todas as perguntas
 * voltavam como se tivessem casado (sucesso falso). Irmão restante de
 * 309B (grupos), 318B (posts por tipo) e 326B/327B (cardápio) — os
 * buckets federados e menções já falham fechado.
 */
const mocks = vi.hoisted(() => ({
  result: { data: [] as unknown[], error: null as unknown },
  orCalls: [] as string[],
  fromCalls: [] as string[],
}));

vi.mock("@/integrations/supabase", () => ({
  supabase: {
    from: (table: string) => {
      mocks.fromCalls.push(table);
      const builder: Record<string, unknown> = {};
      for (const method of ["select", "eq", "in", "order", "limit"]) {
        builder[method] = () => builder;
      }
      builder.or = (filter: string) => {
        mocks.orCalls.push(filter);
        return builder;
      };
      builder.then = (
        onFulfilled: (value: unknown) => unknown,
        onRejected?: (reason: unknown) => unknown,
      ) => Promise.resolve(mocks.result).then(onFulfilled, onRejected);
      return builder;
    },
  },
}));
vi.mock("@/shared/utils/errorTracking", () => ({ trackError: vi.fn() }));
vi.mock("@/core/profiles/services/ProfileService", () => ({
  profileService: { getProfilesSummary: vi.fn(async () => []) },
}));
vi.mock("@/core/professional/services/ProfessionalService", () => ({
  ProfessionalService: { searchProfessionals: vi.fn(async () => []) },
}));
vi.mock("@/core/business/services/BusinessService", () => ({
  BusinessService: { searchBusinessesByName: vi.fn(async () => []) },
}));

import { CommunityQAService } from "./CommunityQAService";

const questionRow = {
  id: "q-1",
  title: "Onde tem farmácia aberta?",
  description: "Preciso de remédio hoje",
  category: "geral",
  answers_count: 0,
  resolved: false,
  created_at: "2026-12-18T00:00:00.000Z",
  author_profile_id: "p-1",
  location_id: "loc-1",
  location: null,
};

beforeEach(() => {
  mocks.result = { data: [questionRow], error: null };
  mocks.orCalls = [];
  mocks.fromCalls = [];
});

describe("getQuestionsPage — busca impesquisável falha fechado (328B)", () => {
  it("termo impesquisável não lista tudo: página vazia sem consultar", async () => {
    const page = await CommunityQAService.getQuestionsPage({ search: "%%%" });

    expect(page).toEqual({ items: [], nextCursor: null });
    expect(mocks.fromCalls).toEqual([]);
  });

  it("outro termo impesquisável (___) também não consulta", async () => {
    const page = await CommunityQAService.getQuestionsPage({ search: "___" });

    expect(page.items).toEqual([]);
    expect(mocks.fromCalls).toEqual([]);
  });

  it("sem busca (ou só espaços) lista normalmente, sem filtro de texto", async () => {
    const page = await CommunityQAService.getQuestionsPage({ search: "   " });

    expect(page.items).toHaveLength(1);
    expect(mocks.fromCalls).toEqual(["community_questions"]);
    expect(mocks.orCalls).toEqual([]);
  });

  it("termo pesquisável segue pelo SSOT acento-insensível em title/description", async () => {
    const page = await CommunityQAService.getQuestionsPage({ search: "farmacia" });

    expect(page.items).toHaveLength(1);
    expect(mocks.orCalls).toHaveLength(1);
    expect(mocks.orCalls[0]).toContain("title.ilike.%farmacia%");
    expect(mocks.orCalls[0]).toContain("description.ilike.%farmacia%");
    // variante acento-insensível do SSOT (letra acentuável vira _)
    expect(mocks.orCalls[0]).toContain("title.ilike.%f_rm____%");
  });

  it("erro do banco continua propagando (erro ≠ vazio)", async () => {
    mocks.result = { data: [], error: new Error("db fora do ar") };

    await expect(
      CommunityQAService.getQuestionsPage({ search: "farmacia" }),
    ).rejects.toThrow("db fora do ar");
  });
});
