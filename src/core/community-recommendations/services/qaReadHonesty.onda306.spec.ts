import { beforeEach, describe, expect, it, vi } from "vitest";

// Onda 306B — leitura honesta do Q&A: erro ≠ não encontrada / vazio.
// getQuestionById devolvia null em qualquer erro (página afirmava
// "Pergunta não encontrada") e getAnswersByQuestionId devolvia []
// (lista vazia inventada); a subconsulta de curtidas descartava o
// erro e inventava liked=false. getQuestionsPage já propagava.

const state = {
  question: { data: null as unknown, error: null as unknown },
  answers: { data: [] as unknown, error: null as unknown },
  likes: { data: [] as unknown, error: null as unknown },
};

function builder(table: string) {
  const b: Record<string, unknown> = {};
  for (const m of ["select", "eq", "order", "limit", "in"]) {
    b[m] = () => b;
  }
  b.maybeSingle = () => Promise.resolve(state.question);
  b.returns = () =>
    Promise.resolve(table === "question_answer_likes" ? state.likes : state.answers);
  return b;
}

vi.mock("@/integrations/supabase", () => ({
  supabase: { from: (table: string) => builder(table) },
}));
vi.mock("@/shared/utils/errorTracking", () => ({ trackError: vi.fn() }));
vi.mock("@/core/profiles/services/ProfileService", () => ({
  profileService: { getProfilesSummary: vi.fn(async () => []) },
}));
vi.mock("@/core/professional/services/ProfessionalService", () => ({
  ProfessionalService: { getProfessionalsByIds: vi.fn(async () => []) },
}));
vi.mock("@/core/business/services/BusinessService", () => ({
  BusinessService: { getBusinessesByIds: vi.fn(async () => []) },
}));

import { CommunityQAService } from "./CommunityQAService";

const answerRow = {
  id: "a1", question_id: "q1", content: "texto", likes_count: 0,
  is_best_answer: false, created_at: "2026-01-01T00:00:00Z",
  author_profile_id: "p1", professional_id: null, business_id: null,
};

beforeEach(() => {
  state.question = { data: null, error: null };
  state.answers = { data: [], error: null };
  state.likes = { data: [], error: null };
});

describe("CommunityQAService — leitura honesta (onda 306B)", () => {
  it("erro ao ler pergunta propaga, não vira null (404 falso)", async () => {
    state.question = { data: null, error: new Error("boom") };
    await expect(CommunityQAService.getQuestionById("q1")).rejects.toThrow("boom");
  });

  it("pergunta inexistente em leitura ok continua null", async () => {
    await expect(CommunityQAService.getQuestionById("q1")).resolves.toBeNull();
  });

  it("erro ao ler respostas propaga, não vira [] (vazio falso)", async () => {
    state.answers = { data: null, error: new Error("boom") };
    await expect(CommunityQAService.getAnswersByQuestionId("q1")).rejects.toThrow("boom");
  });

  it("zero respostas em leitura ok continua página vazia sem truncamento", async () => {
    await expect(CommunityQAService.getAnswersByQuestionId("q1")).resolves.toEqual({
      items: [],
      hasMore: false,
    });
  });

  it("erro na subconsulta de curtidas propaga, não inventa liked=false", async () => {
    state.answers = { data: [answerRow], error: null };
    state.likes = { data: null, error: new Error("likes boom") };
    await expect(
      CommunityQAService.getAnswersByQuestionId("q1", "u1"),
    ).rejects.toThrow("likes boom");
  });
});
