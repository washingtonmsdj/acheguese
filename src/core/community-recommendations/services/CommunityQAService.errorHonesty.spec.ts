import { beforeEach, describe, expect, it, vi } from "vitest";

// Onda 286B — Q&A da comunidade: erro de leitura/ação não vira vazio,
// "não encontrada" nem silêncio. getQuestionsPage já relançava; as demais
// leituras engoliam erro -> null/[] (detalhe afirmava "Pergunta não
// encontrada" e "0 Respostas / Seja o primeiro" em falha de rede/RLS) e
// markBestAnswer/toggleAnswerLike/searchMentions devolviam false/null/[]
// sem nenhum feedback no hook.

const state = vi.hoisted(() => ({
  question: { data: null as unknown, error: null as unknown },
  answers: { data: [] as unknown, error: null as unknown },
  likes: { data: [] as unknown, error: null as unknown },
  rpc: { data: null as unknown, error: null as unknown },
  searchError: null as unknown,
}));

vi.mock("@/integrations/supabase", () => ({
  supabase: {
    from: (table: string) => {
      const result = () =>
        table === "community_questions"
          ? state.question
          : table === "question_answers"
            ? state.answers
            : state.likes;
      const chain: Record<string, unknown> = {};
      for (const method of ["select", "eq", "order", "limit", "in"]) {
        chain[method] = () => chain;
      }
      chain.maybeSingle = () => Promise.resolve(result());
      chain.returns = () => Promise.resolve(result());
      return chain;
    },
    rpc: () => Promise.resolve(state.rpc),
  },
}));

vi.mock("@/shared/utils/errorTracking", () => ({ trackError: vi.fn() }));
vi.mock("@/core/profiles/services/ProfileService", () => ({
  profileService: { getProfilesSummary: vi.fn().mockResolvedValue([]) },
}));
vi.mock("@/core/professional/services/ProfessionalService", () => ({
  ProfessionalService: {
    getProfessionalsByIds: vi.fn().mockResolvedValue([]),
    searchProfessionals: vi.fn(async () => {
      if (state.searchError) throw state.searchError;
      return [];
    }),
  },
}));
vi.mock("@/core/business/services/BusinessService", () => ({
  BusinessService: {
    getBusinessesByIds: vi.fn().mockResolvedValue([]),
    searchBusinessesByName: vi.fn().mockResolvedValue([]),
  },
}));

import { CommunityQAService } from "./CommunityQAService";

const dbError = { message: "boom", code: "PGRST000" };
const answerRow = {
  id: "a1",
  question_id: "q1",
  content: "Indico o seu Zé.",
  likes_count: 2,
  is_best_answer: false,
  created_at: "2026-01-01T00:00:00Z",
  author_profile_id: "p1",
  professional_id: null,
  business_id: null,
};

describe("CommunityQAService — erro != vazio/não-encontrado (onda 286B)", () => {
  beforeEach(() => {
    state.question = { data: null, error: null };
    state.answers = { data: [], error: null };
    state.likes = { data: [], error: null };
    state.rpc = { data: null, error: null };
    state.searchError = null;
  });

  it("getQuestionById: erro relança, inexistente continua null", async () => {
    state.question = { data: null, error: dbError };
    await expect(CommunityQAService.getQuestionById("q1")).rejects.toEqual(dbError);

    state.question = { data: null, error: null };
    await expect(CommunityQAService.getQuestionById("q1")).resolves.toBeNull();
  });

  it("getAnswersByQuestionId: erro relança, vazio legítimo continua []", async () => {
    state.answers = { data: null, error: dbError };
    await expect(CommunityQAService.getAnswersByQuestionId("q1")).rejects.toEqual(dbError);

    state.answers = { data: [], error: null };
    await expect(CommunityQAService.getAnswersByQuestionId("q1")).resolves.toEqual({ items: [], hasMore: false });
  });

  it("getAnswersByQuestionId: erro na subleitura de likes não finge liked=false", async () => {
    state.answers = { data: [answerRow], error: null };
    state.likes = { data: null, error: dbError };
    await expect(
      CommunityQAService.getAnswersByQuestionId("q1", "u1"),
    ).rejects.toEqual(dbError);
  });

  it("markBestAnswer: erro relança em vez de false silencioso", async () => {
    state.rpc = { data: null, error: dbError };
    await expect(CommunityQAService.markBestAnswer("q1", "a1")).rejects.toEqual(dbError);

    state.rpc = { data: null, error: null };
    await expect(CommunityQAService.markBestAnswer("q1", "a1")).resolves.toBeUndefined();
  });

  it("toggleAnswerLike: erro e payload inválido relançam em vez de null silencioso", async () => {
    state.rpc = { data: null, error: dbError };
    await expect(CommunityQAService.toggleAnswerLike("a1")).rejects.toEqual(dbError);

    state.rpc = { data: { liked: "sim" }, error: null };
    await expect(CommunityQAService.toggleAnswerLike("a1")).rejects.toThrow(
      "Invalid answer-like response",
    );

    state.rpc = { data: { liked: true, new_count: 3 }, error: null };
    await expect(CommunityQAService.toggleAnswerLike("a1")).resolves.toEqual({
      liked: true,
      newCount: 3,
    });
  });

  it("searchMentions: falha de uma fonte vira partialError (API evoluída na main), termo curto não busca", async () => {
    state.searchError = dbError;
    await expect(CommunityQAService.searchMentions("pizza")).resolves.toEqual({
      results: [],
      partialError: true,
    });
    await expect(CommunityQAService.searchMentions("p")).resolves.toEqual({
      results: [],
      partialError: false,
    });
  });
});
