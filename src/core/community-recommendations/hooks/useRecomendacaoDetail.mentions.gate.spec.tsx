/**
 * Onda 12 — portão anti-obsoleto no autocomplete de menções do Q&A.
 *
 * O AnswerForm chama `searchMentions` a cada tecla, sem debounce, e o
 * hook aplicava o resultado sem guarda nenhuma: a busca lenta de um
 * termo anterior resolvia depois da do termo atual e sobrescrevia as
 * sugestões — o usuário podia selecionar a menção de outro termo.
 * Selecionar/limpar também não invalidava a busca em voo: a resposta
 * tardia repovoava a lista que tinha acabado de fechar.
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
      getAnswersByQuestionId: vi.fn().mockResolvedValue([]),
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

describe("useRecomendacaoDetail — autocomplete de menções com portão (onda 12)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("resposta lenta do termo anterior não sobrescreve as sugestões do termo atual", async () => {
    const slow = deferred<MentionResult[]>();
    const fast = deferred<MentionResult[]>();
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
      fast.resolve([mention("b2", "Pizzaria do Bairro")]);
      await pFast;
    });
    expect(result.current.mentionResults.map((m) => m.id)).toEqual(["b2"]);

    // A lenta resolve depois: não pode trocar as sugestões exibidas.
    await act(async () => {
      slow.resolve([mention("b1", "Pintura Residencial")]);
      await pSlow;
    });
    expect(result.current.mentionResults.map((m) => m.id)).toEqual(["b2"]);
    expect(result.current.mentionSearch).toBe("pizza");
  });

  it("selecionar uma menção invalida a busca em voo — resposta tardia não repovoa a lista", async () => {
    const pending = deferred<MentionResult[]>();
    searchMentions.mockReturnValueOnce(pending.promise);

    const { result } = renderHook(() => useRecomendacaoDetail());

    let p!: Promise<void>;
    act(() => {
      p = result.current.searchMentions("piz");
    });
    act(() => {
      result.current.selectMention(mention("b2", "Pizzaria do Bairro"));
    });
    expect(result.current.mentionResults).toEqual([]);

    await act(async () => {
      pending.resolve([mention("b9", "Resultado Tardio")]);
      await p;
    });
    expect(result.current.mentionResults).toEqual([]);
    expect(result.current.selectedBiz).toBe("b2");
  });

  it("encurtar o termo pra menos de 2 caracteres limpa e invalida a busca em voo", async () => {
    const pending = deferred<MentionResult[]>();
    searchMentions.mockReturnValueOnce(pending.promise);

    const { result } = renderHook(() => useRecomendacaoDetail());

    let p!: Promise<void>;
    act(() => {
      p = result.current.searchMentions("piz");
    });
    await act(async () => {
      await result.current.searchMentions("p");
    });
    expect(result.current.mentionResults).toEqual([]);

    await act(async () => {
      pending.resolve([mention("b9", "Resultado Tardio")]);
      await p;
    });
    expect(result.current.mentionResults).toEqual([]);
  });

  it("busca atual aplica as sugestões (sem regressão)", async () => {
    searchMentions.mockResolvedValueOnce([mention("b1", "Açaí da Lu")]);

    const { result } = renderHook(() => useRecomendacaoDetail());

    await act(async () => {
      await result.current.searchMentions("acai");
    });
    expect(result.current.mentionResults.map((m) => m.id)).toEqual(["b1"]);
    expect(result.current.mentionSearch).toBe("acai");
  });
});
