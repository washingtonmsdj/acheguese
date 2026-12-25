/**
 * Onda 327B — respostas do Q&A truncadas em 100 sem aviso.
 * getAnswersByQuestionId pedia limit(100) e devolvia só o array: com
 * 150 respostas a página afirmava "100 Respostas" e as 50 mais novas
 * (inclusive a recém-enviada, após "Resposta enviada!") sumiam em
 * silêncio. Agora pede página+1 e devolve { items, hasMore }; a lista
 * mostra "100+" e o aviso de truncamento.
 */
import { render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({
  rows: [] as unknown[],
  limitArg: null as number | null,
}));

vi.mock("@/integrations/supabase", () => ({
  supabase: {
    from: () => ({
      select: () => ({
        eq: () => ({
          order: () => ({
            limit: (n: number) => {
              state.limitArg = n;
              return {
                returns: () =>
                  Promise.resolve({
                    data: state.rows.slice(0, n),
                    error: null,
                  }),
              };
            },
          }),
        }),
      }),
    }),
  },
}));

vi.mock("@/core/profiles/services/ProfileService", () => ({
  profileService: { getProfilesSummary: () => Promise.resolve([]) },
}));
vi.mock("@/core/professional/services/ProfessionalService", () => ({
  ProfessionalService: { getProfessionalsByIds: () => Promise.resolve([]) },
}));
vi.mock("@/core/business/services/BusinessService", () => ({
  BusinessService: { getBusinessesByIds: () => Promise.resolve([]) },
}));
vi.mock("@/shared/components/recomendacoes/AnswerCard", () => ({
  AnswerCard: ({ answer }: { answer: { id: string } }) => (
    <div>{answer.id}</div>
  ),
}));

import { CommunityQAService } from "./CommunityQAService";
import { AnswersList } from "@/shared/components/recomendacoes/AnswersList";

function row(i: number) {
  return {
    id: `a${i}`,
    question_id: "q1",
    content: `resposta ${i}`,
    likes_count: 0,
    is_best_answer: false,
    created_at: "2026-12-18T00:00:00Z",
    author_profile_id: "p1",
    professional_id: null,
    business_id: null,
  };
}

describe("onda327 Q&A: truncamento de respostas é honesto", () => {
  beforeEach(() => {
    state.rows = [];
    state.limitArg = null;
  });

  it("101+ respostas: pede 101, devolve 100 itens e hasMore=true", async () => {
    state.rows = Array.from({ length: 150 }, (_, i) => row(i));
    const page = await CommunityQAService.getAnswersByQuestionId("q1");
    expect(state.limitArg).toBe(101);
    expect(page.items).toHaveLength(100);
    expect(page.hasMore).toBe(true);
  });

  it("exatamente 100 respostas: hasMore=false (sem '+' inventado)", async () => {
    state.rows = Array.from({ length: 100 }, (_, i) => row(i));
    const page = await CommunityQAService.getAnswersByQuestionId("q1");
    expect(page.items).toHaveLength(100);
    expect(page.hasMore).toBe(false);
  });

  it("zero respostas: página vazia com hasMore=false", async () => {
    const page = await CommunityQAService.getAnswersByQuestionId("q1");
    expect(page).toEqual({ items: [], hasMore: false });
  });

  it("lista com hasMore afirma 'N+' e avisa o truncamento", () => {
    const answers = [row(0), row(1)].map((r) => ({
      id: r.id,
      question_id: r.question_id,
      texto: r.content,
      curtidas: 0,
      melhor_resposta: false,
      created_at: r.created_at,
      autor_id: r.author_profile_id,
    }));
    render(
      <AnswersList
        answers={answers}
        hasMore
        isAuthor={false}
        onToggleLike={vi.fn()}
        onMarkBest={vi.fn()}
        onReport={vi.fn()}
        onNavigateToProfessional={vi.fn()}
        onNavigateToBusiness={vi.fn()}
      />,
    );
    expect(screen.getByText("2+ Respostas")).toBeTruthy();
    expect(screen.getByText(/primeiras respostas/i)).toBeTruthy();
  });

  it("lista sem hasMore mantém contagem exata, sem aviso", () => {
    const answers = [
      {
        id: "a0",
        question_id: "q1",
        texto: "x",
        curtidas: 0,
        melhor_resposta: false,
        created_at: "2026-12-18T00:00:00Z",
        autor_id: "p1",
      },
    ];
    render(
      <AnswersList
        answers={answers}
        isAuthor={false}
        onToggleLike={vi.fn()}
        onMarkBest={vi.fn()}
        onReport={vi.fn()}
        onNavigateToProfessional={vi.fn()}
        onNavigateToBusiness={vi.fn()}
      />,
    );
    expect(screen.getByText("1 Resposta")).toBeTruthy();
    expect(screen.queryByText(/primeiras respostas/i)).toBeNull();
  });
});
