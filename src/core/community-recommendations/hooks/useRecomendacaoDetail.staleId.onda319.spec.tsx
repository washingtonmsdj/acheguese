/**
 * Onda 319B — detalhe Q&A não mostra a pergunta anterior.
 *
 * Trocar de pergunta (id da rota) sem desmontar o hook mantinha
 * pergunta/respostas/rascunho da anterior na tela e, pior, a leitura
 * lenta da pergunta antiga resolvia depois da nova e sobrescrevia o
 * estado: o usuário via (e respondia mirando o id novo) a pergunta
 * errada. O rascunho e a menção selecionada também atravessavam a
 * troca e iam parar na resposta da outra pergunta.
 */
import { act, renderHook } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { CommunityQAService } from "@/core/community-recommendations/services/CommunityQAService";
import type {
  CommunityAnswer,
  CommunityQuestion,
} from "@/core/community-recommendations/qa-types";
import { useRecomendacaoDetail } from "./useRecomendacaoDetail";

const route = { id: "q1" };

vi.mock("react-router-dom", () => ({
  useParams: () => ({ id: route.id }),
  useNavigate: () => vi.fn(),
}));

vi.mock("@/core/session", () => ({
  useSessionContext: () => ({
    user: { id: "u1" },
    activeProfile: { id: "p1" },
  }),
}));

vi.mock("@/shared/hooks/use-toast", () => ({
  useToast: () => ({ toast: vi.fn() }),
}));

vi.mock("@/core/routing/hooks/useAppUrls", () => ({
  useAppUrls: () => ({ auth: { login: "/login" } }),
}));

vi.mock(
  "@/core/community-recommendations/services/CommunityQAService",
  () => ({
    CommunityQAService: {
      getQuestionById: vi.fn(),
      getAnswersByQuestionId: vi.fn(),
      createAnswer: vi.fn(),
      searchMentions: vi.fn(),
    },
  }),
);

const getQuestionById = vi.mocked(CommunityQAService.getQuestionById);
const getAnswersByQuestionId = vi.mocked(
  CommunityQAService.getAnswersByQuestionId,
);

function deferred<T>() {
  let resolve!: (v: T) => void;
  const promise = new Promise<T>((res) => {
    resolve = res;
  });
  return { promise, resolve };
}

const question = (id: string): CommunityQuestion => ({
  id,
  titulo: `Pergunta ${id}`,
  description: "",
  category: "geral",
  respostas_count: 0,
  resolved: false,
  created_at: "2026-01-01T00:00:00Z",
  autor_id: "autor",
});

const answer = (id: string, questionId: string): CommunityAnswer => ({
  id,
  question_id: questionId,
  texto: `Resposta ${id}`,
  curtidas: 0,
  melhor_resposta: false,
  created_at: "2026-01-01T00:00:00Z",
  autor_id: "autor",
});

describe("useRecomendacaoDetail — troca de pergunta sem estado obsoleto (onda 319B)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    route.id = "q1";
    getAnswersByQuestionId.mockResolvedValue({ items: [], hasMore: false });
  });

  it("leitura lenta da pergunta anterior não sobrescreve a atual", async () => {
    const slowQ1 = deferred<CommunityQuestion | null>();
    const fastQ2 = deferred<CommunityQuestion | null>();
    getQuestionById
      .mockReturnValueOnce(slowQ1.promise)
      .mockReturnValueOnce(fastQ2.promise);
    getAnswersByQuestionId.mockImplementation(async (qid: string) => ({
      items: [answer(`a-${qid}`, qid)],
      hasMore: false,
    }));

    const { result, rerender } = renderHook(() => useRecomendacaoDetail());

    route.id = "q2";
    rerender();

    await act(async () => {
      fastQ2.resolve(question("q2"));
      await fastQ2.promise;
    });
    // Aguarda o loadAnswers encadeado.
    await act(async () => {});
    expect(result.current.question?.id).toBe("q2");
    expect(result.current.answers.map((a) => a.id)).toEqual(["a-q2"]);
    expect(result.current.loading).toBe(false);

    await act(async () => {
      slowQ1.resolve(question("q1"));
      await slowQ1.promise;
    });
    await act(async () => {});
    expect(result.current.question?.id).toBe("q2");
    expect(result.current.answers.map((a) => a.id)).toEqual(["a-q2"]);
    expect(result.current.notFound).toBe(false);
  });

  it("trocar de pergunta limpa pergunta, respostas, rascunho e menção anteriores", async () => {
    getQuestionById.mockImplementation(async (qid: string) =>
      question(qid),
    );
    getAnswersByQuestionId.mockImplementation(async (qid: string) => ({
      items: [answer(`a-${qid}`, qid)],
      hasMore: false,
    }));

    const { result, rerender } = renderHook(() => useRecomendacaoDetail());
    await act(async () => {});
    expect(result.current.question?.id).toBe("q1");

    act(() => {
      result.current.setAnswerText("rascunho da q1");
      result.current.selectMention({
        id: "b1",
        name: "Loja",
        type: "business",
      });
    });
    expect(result.current.selectedBiz).toBe("b1");

    const pendingQ2 = deferred<CommunityQuestion | null>();
    getQuestionById.mockReturnValueOnce(pendingQ2.promise);
    route.id = "q2";
    rerender();

    // Enquanto q2 carrega, nada da q1 pode continuar na tela.
    expect(result.current.question).toBeNull();
    expect(result.current.answers).toEqual([]);
    expect(result.current.answerText).toBe("");
    expect(result.current.selectedBiz).toBeNull();
    expect(result.current.loading).toBe(true);

    await act(async () => {
      pendingQ2.resolve(question("q2"));
      await pendingQ2.promise;
    });
    await act(async () => {});
    expect(result.current.question?.id).toBe("q2");
  });

  it("pergunta atual ausente marca notFound (sem regressão)", async () => {
    getQuestionById.mockResolvedValueOnce(null);
    const { result } = renderHook(() => useRecomendacaoDetail());
    await act(async () => {});
    expect(result.current.notFound).toBe(true);
    expect(result.current.loading).toBe(false);
    expect(result.current.question).toBeNull();
  });
});
