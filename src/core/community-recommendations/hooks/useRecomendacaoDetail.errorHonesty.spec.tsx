import { act, renderHook, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

// Onda 286B — detalhe Q&A: falha de carga não é "pergunta não encontrada"
// nem "0 respostas"; curtir/marcar melhor/buscar menção com erro avisa
// em vez de silêncio. Retry recarrega sem remontar a página.

const toast = vi.hoisted(() => vi.fn());

vi.mock("react-router-dom", () => ({
  useParams: () => ({ id: "q1" }),
  useNavigate: () => vi.fn(),
}));
vi.mock("@/core/session", () => ({
  useSessionContext: () => ({
    user: { id: "u1" },
    activeProfile: { id: "p1" },
  }),
}));
vi.mock("@/shared/hooks/use-toast", () => ({ useToast: () => ({ toast }) }));
vi.mock("@/core/routing/hooks/useAppUrls", () => ({
  useAppUrls: () => ({ auth: { login: "/login" } }),
}));
vi.mock("@/core/community-recommendations/services/CommunityQAService", () => ({
  CommunityQAService: {
    getQuestionById: vi.fn(),
    getAnswersByQuestionId: vi.fn(),
    createAnswer: vi.fn(),
    toggleAnswerLike: vi.fn(),
    markBestAnswer: vi.fn(),
    searchMentions: vi.fn(),
  },
}));

import { CommunityQAService } from "@/core/community-recommendations/services/CommunityQAService";
import { useRecomendacaoDetail } from "./useRecomendacaoDetail";

const svc = vi.mocked(CommunityQAService);
const question = {
  id: "q1",
  titulo: "Indicação?",
  autor_id: "p1",
} as never;
const answer = { id: "a1", liked: false, curtidas: 0 } as never;

describe("useRecomendacaoDetail — erro honesto (onda 286B)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    svc.getQuestionById.mockResolvedValue(question);
    svc.getAnswersByQuestionId.mockResolvedValue({ items: [answer], hasMore: false });
  });

  it("falha ao carregar a pergunta: loadError, nunca notFound; retry recupera", async () => {
    svc.getQuestionById.mockRejectedValueOnce(new Error("rede"));
    const { result } = renderHook(() => useRecomendacaoDetail());

    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(result.current.loadError).toBe(true);
    expect(result.current.notFound).toBe(false);
    expect(result.current.question).toBeNull();

    await act(async () => {
      await result.current.retryLoad();
    });
    expect(result.current.loadError).toBe(false);
    expect(result.current.question).not.toBeNull();
    expect(result.current.answers).toHaveLength(1);
  });

  it("pergunta inexistente continua notFound sem loadError", async () => {
    svc.getQuestionById.mockResolvedValueOnce(null);
    const { result } = renderHook(() => useRecomendacaoDetail());
    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(result.current.notFound).toBe(true);
    expect(result.current.loadError).toBe(false);
  });

  it("falha nas respostas: answersError sem fingir lista vazia definitiva", async () => {
    svc.getAnswersByQuestionId.mockRejectedValueOnce(new Error("rede"));
    const { result } = renderHook(() => useRecomendacaoDetail());
    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(result.current.question).not.toBeNull();
    expect(result.current.answersError).toBe(true);
    expect(result.current.answers).toEqual([]);
  });

  it("curtir/marcar melhor com erro avisa por toast, sem sucesso falso", async () => {
    const { result } = renderHook(() => useRecomendacaoDetail());
    await waitFor(() => expect(result.current.loading).toBe(false));

    svc.toggleAnswerLike.mockRejectedValueOnce(new Error("rede"));
    await act(async () => {
      await result.current.toggleLike("a1");
    });
    expect(toast).toHaveBeenCalledWith(
      expect.objectContaining({ variant: "destructive" }),
    );

    toast.mockClear();
    svc.markBestAnswer.mockRejectedValueOnce(new Error("rede"));
    await act(async () => {
      await result.current.markBestAnswer("a1");
    });
    expect(toast).toHaveBeenCalledWith(
      expect.objectContaining({ variant: "destructive" }),
    );
    expect(toast).not.toHaveBeenCalledWith(
      expect.objectContaining({ title: "Melhor resposta marcada!" }),
    );
  });

  it("busca de menções com erro marca mentionError, sucesso limpa", async () => {
    const { result } = renderHook(() => useRecomendacaoDetail());
    await waitFor(() => expect(result.current.loading).toBe(false));

    svc.searchMentions.mockRejectedValueOnce(new Error("rede"));
    await act(async () => {
      await result.current.searchMentions("pizza");
    });
    expect(result.current.mentionError).toBe("erro");
    expect(result.current.mentionResults).toEqual([]);

    svc.searchMentions.mockResolvedValueOnce({ results: [], partialError: false });
    await act(async () => {
      await result.current.searchMentions("pizza");
    });
    expect(result.current.mentionError).toBeNull();
  });
});
