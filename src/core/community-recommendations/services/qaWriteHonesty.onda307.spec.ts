import { beforeEach, describe, expect, it, vi } from "vitest";

// Onda 307B — escritas do Q&A honestas (CommunityQAService).
//
// Defeito: createQuestion/createAnswer devolviam `null` em qualquer erro
// (inclusive do portão de validação), markBestAnswer devolvia `false` e
// toggleAnswerLike devolvia `null` — o hook ignorava false/null e a falha
// de curtir/marcar melhor resposta era silenciosa, sem toast nem estado.
// Correção: erro de escrita propaga (log + throw); sucesso é o único
// desfecho que resolve. `null`/`false` deixam de existir no contrato.

const state = vi.hoisted(() => ({
  insertError: null as { message: string } | null,
  rpcError: null as { message: string } | null,
  rpcData: null as unknown,
}));

const fakeRow = {
  id: "q1",
  title: "Titulo",
  description: "",
  category: "services",
  answers_count: 0,
  resolved: false,
  created_at: "2026-01-01T00:00:00Z",
  author_profile_id: "p1",
  location_id: "loc1",
  question_id: "q1",
  content: "texto",
  likes_count: 0,
  is_best_answer: false,
  professional_id: null,
  business_id: null,
};

vi.mock("@/integrations/supabase", () => ({
  supabase: {
    from: () => ({
      insert: () => ({
        select: () => ({
          single: () =>
            Promise.resolve(
              state.insertError
                ? { data: null, error: state.insertError }
                : { data: fakeRow, error: null },
            ),
        }),
      }),
    }),
    rpc: () =>
      Promise.resolve(
        state.rpcError
          ? { data: null, error: state.rpcError }
          : { data: state.rpcData, error: null },
      ),
  },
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

import { CommunityQAService } from "@/core/community-recommendations/services/CommunityQAService";

describe("CommunityQAService — erro de escrita propaga, não vira null/false", () => {
  beforeEach(() => {
    state.insertError = null;
    state.rpcError = null;
    state.rpcData = null;
  });

  it("createQuestion: erro de insert rejeita (não devolve null)", async () => {
    state.insertError = { message: "insert recusado" };
    await expect(
      CommunityQAService.createQuestion({
        titulo: "Alguém indica um eletricista?",
        description: "",
        category: "services",
        location_id: "loc1",
      }),
    ).rejects.toMatchObject({ message: "insert recusado" });
  });

  it("createAnswer: erro de insert rejeita (não devolve null)", async () => {
    state.insertError = { message: "insert recusado" };
    await expect(
      CommunityQAService.createAnswer({ question_id: "q1", texto: "Indico o seu Zé." }),
    ).rejects.toMatchObject({ message: "insert recusado" });
  });

  it("markBestAnswer: erro da RPC rejeita; sucesso resolve sem booleano", async () => {
    state.rpcError = { message: "rpc recusada" };
    await expect(CommunityQAService.markBestAnswer("q1", "a1")).rejects.toMatchObject({
      message: "rpc recusada",
    });

    state.rpcError = null;
    await expect(CommunityQAService.markBestAnswer("q1", "a1")).resolves.toBeUndefined();
  });

  it("toggleAnswerLike: erro da RPC e payload inválido rejeitam; sucesso devolve o fato", async () => {
    state.rpcError = { message: "rpc recusada" };
    await expect(CommunityQAService.toggleAnswerLike("a1")).rejects.toMatchObject({
      message: "rpc recusada",
    });

    state.rpcError = null;
    state.rpcData = { liked: "sim", new_count: "3" };
    await expect(CommunityQAService.toggleAnswerLike("a1")).rejects.toThrow(
      "Invalid answer-like response",
    );

    state.rpcData = { liked: true, new_count: 3 };
    await expect(CommunityQAService.toggleAnswerLike("a1")).resolves.toEqual({
      liked: true,
      newCount: 3,
    });
  });

  it("sucesso real de createQuestion/createAnswer intacto", async () => {
    const question = await CommunityQAService.createQuestion({
      titulo: "Alguém indica um eletricista?",
      description: "",
      category: "services",
      location_id: "loc1",
    });
    expect(question.id).toBe("q1");

    const answer = await CommunityQAService.createAnswer({
      question_id: "q1",
      texto: "Indico o seu Zé.",
    });
    expect(answer.id).toBe("q1");
    expect(answer.texto).toBe("texto");
  });
});
