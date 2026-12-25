/**
 * Onda 317B — erro no autocomplete de menções vira estado próprio.
 *
 * Com o serviço propagando o erro (antes devolvia []), o hook precisa
 * capturar sem quebrar a digitação: falha da busca atual liga
 * `mentionSearchError` (a tela mostra erro + tentar novamente, nunca
 * "nenhuma indicação"), falha de termo obsoleto é ignorada pelo portão
 * anti-obsoleto da onda 12, e sucesso/seleção limpam o erro.
 */
import { act, renderHook } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { CommunityQAService } from "@/core/community-recommendations/services/CommunityQAService";
import type { MentionResult } from "@/core/community-recommendations/qa-types";
import { useRecomendacaoDetail } from "./useRecomendacaoDetail";

vi.mock("react-router-dom", () => ({
  useParams: () => ({ id: "q1" }),
  useNavigate: () => vi.fn(),
}));

vi.mock("@/core/session", () => ({
  useSessionContext: () => ({ user: null, activeProfile: null }),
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
      getQuestionById: vi.fn().mockResolvedValue(null),
      getAnswersByQuestionId: vi.fn().mockResolvedValue({ items: [], hasMore: false }),
      searchMentions: vi.fn(),
    },
  }),
);

const searchMentions = vi.mocked(CommunityQAService.searchMentions);

function deferred<T>() {
  let resolve!: (v: T) => void;
  let reject!: (e: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

const mention = (id: string, name: string): MentionResult => ({
  id,
  name,
  type: "business",
});

describe("useRecomendacaoDetail — erro de menções (onda 317B)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("falha da busca atual liga mentionSearchError e limpa sugestões", async () => {
    searchMentions.mockRejectedValueOnce(new Error("network down"));
    const { result } = renderHook(() => useRecomendacaoDetail());

    await act(async () => {
      await result.current.searchMentions("pizza");
    });

    expect(result.current.mentionSearchError).toBe(true);
    expect(result.current.mentionSearching).toBe(false);
    expect(result.current.mentionResults).toEqual([]);
  });

  it("sucesso depois do erro limpa o estado de erro", async () => {
    searchMentions
      .mockRejectedValueOnce(new Error("network down"))
      .mockResolvedValueOnce({ results: [mention("b1", "Pizzaria do Bairro")], partialError: false });
    const { result } = renderHook(() => useRecomendacaoDetail());

    await act(async () => {
      await result.current.searchMentions("pizza");
    });
    expect(result.current.mentionSearchError).toBe(true);

    await act(async () => {
      await result.current.searchMentions("pizza");
    });
    expect(result.current.mentionSearchError).toBe(false);
    expect(result.current.mentionResults.map((m) => m.id)).toEqual(["b1"]);
  });

  it("falha de termo obsoleto não liga o erro da busca atual", async () => {
    const slow = deferred<{ results: MentionResult[]; partialError: boolean }>();
    const fast = deferred<{ results: MentionResult[]; partialError: boolean }>();
    searchMentions
      .mockReturnValueOnce(slow.promise)
      .mockReturnValueOnce(fast.promise);
    const { result } = renderHook(() => useRecomendacaoDetail());

    let pSlow!: Promise<void>;
    let pFast!: Promise<void>;
    act(() => {
      pSlow = result.current.searchMentions("pi");
      pFast = result.current.searchMentions("pizza");
    });

    await act(async () => {
      fast.resolve({ results: [mention("b2", "Pizzaria do Bairro")], partialError: false });
      await pFast;
    });
    await act(async () => {
      slow.reject(new Error("network down"));
      await pSlow;
    });

    expect(result.current.mentionSearchError).toBe(false);
    expect(result.current.mentionResults.map((m) => m.id)).toEqual(["b2"]);
  });

  it("selecionar uma menção limpa erro e busca em andamento", async () => {
    searchMentions.mockRejectedValueOnce(new Error("network down"));
    const { result } = renderHook(() => useRecomendacaoDetail());

    await act(async () => {
      await result.current.searchMentions("pizza");
    });
    expect(result.current.mentionSearchError).toBe(true);

    act(() => {
      result.current.selectMention(mention("b1", "Pizzaria do Bairro"));
    });
    expect(result.current.mentionSearchError).toBe(false);
    expect(result.current.mentionSearching).toBe(false);
  });
});
