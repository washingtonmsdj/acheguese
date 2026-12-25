/**
 * Onda 14 — portão anti-obsoleto na busca inteligente (`useAISearch`).
 *
 * A busca assistida dispara a busca por dois caminhos que concorrem:
 * o submit manual e o efeito de busca automática, cuja chave muda
 * quando o território resolve/muda (rótulo + ids resolvidos). O hook
 * aplicava o resultado sem guarda nenhuma: a busca lenta — disparada
 * com o contexto do território anterior — resolvia depois da atual e
 * sobrescrevia o estado. A página exibia empresas do território
 * antigo sob o rótulo do território novo (`appliedTerritoryLabel`),
 * e o erro tardio da busca velha apagava um resultado bom.
 */
import { act, renderHook } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import type { AIActionResult } from "../domain/types";
import { useAISearch } from "./useAISearch";

const searchMock = vi.hoisted(() => vi.fn());

vi.mock("../orchestrator/AIOrchestratorService", () => ({
  aiOrchestratorService: { search: searchMock },
}));

function deferred<T>() {
  let resolve!: (v: T) => void;
  let reject!: (e: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

const makeResult = (title: string): AIActionResult => ({
  intent: {
    type: "business_search",
    query: title,
    normalizedQuery: title,
    confidence: 1,
    filters: { tags: [] },
    source: "fallback",
  },
  items: [{ id: title, kind: "business", title, badges: [] }],
  truncated: false,
  message: title,
});

function setup() {
  return renderHook(() =>
    useAISearch({ allowedIntentTypes: ["business_search"] }),
  );
}

describe("useAISearch — busca inteligente com portão (onda 14)", () => {
  it("resposta lenta da busca anterior não sobrescreve o resultado da busca atual", async () => {
    const slow = deferred<AIActionResult>();
    const fast = deferred<AIActionResult>();
    searchMock
      .mockReset()
      .mockReturnValueOnce(slow.promise)
      .mockReturnValueOnce(fast.promise);

    const { result } = setup();

    void act(() => {
      void result.current.search("pizzaria", { territoryLabel: "Antigo" });
    });
    void act(() => {
      void result.current.search("pizzaria", { territoryLabel: "Atual" });
    });
    expect(searchMock).toHaveBeenCalledTimes(2);

    await act(async () => {
      fast.resolve(makeResult("atual"));
      await fast.promise;
    });
    expect(result.current.result?.items[0]?.title).toBe("atual");
    expect(result.current.loading).toBe(false);

    // A lenta (contexto do território anterior) resolve depois:
    // não pode trocar o resultado exibido sob o rótulo novo.
    await act(async () => {
      slow.resolve(makeResult("velho"));
      await slow.promise;
    });
    expect(result.current.result?.items[0]?.title).toBe("atual");
    expect(result.current.error).toBeNull();
  });

  it("erro tardio da busca velha não apaga o resultado bom nem registra erro", async () => {
    const slow = deferred<AIActionResult>();
    const fast = deferred<AIActionResult>();
    searchMock
      .mockReset()
      .mockReturnValueOnce(slow.promise)
      .mockReturnValueOnce(fast.promise);

    const { result } = setup();

    void act(() => {
      void result.current.search("farmacia", {});
    });
    void act(() => {
      void result.current.search("farmacia", {});
    });

    await act(async () => {
      fast.resolve(makeResult("atual"));
      await fast.promise;
    });
    await act(async () => {
      slow.reject(new Error("rede lenta falhou"));
      await slow.promise.catch(() => undefined);
    });

    expect(result.current.result?.items[0]?.title).toBe("atual");
    expect(result.current.error).toBeNull();
    expect(result.current.loading).toBe(false);
  });

  it("resolução da busca velha não apaga o loading da busca nova em voo", async () => {
    const slow = deferred<AIActionResult>();
    const fast = deferred<AIActionResult>();
    searchMock
      .mockReset()
      .mockReturnValueOnce(slow.promise)
      .mockReturnValueOnce(fast.promise);

    const { result } = setup();

    void act(() => {
      void result.current.search("mercado", {});
    });
    void act(() => {
      void result.current.search("mercado", {});
    });
    expect(result.current.loading).toBe(true);

    // A velha resolve primeiro: a busca atual segue em voo.
    await act(async () => {
      slow.resolve(makeResult("velho"));
      await slow.promise;
    });
    expect(result.current.loading).toBe(true);
    expect(result.current.result).toBeNull();

    await act(async () => {
      fast.resolve(makeResult("atual"));
      await fast.promise;
    });
    expect(result.current.loading).toBe(false);
    expect(result.current.result?.items[0]?.title).toBe("atual");
  });

  it("busca atual aplica resultado e limpa o loading (sem regressão)", async () => {
    searchMock.mockReset().mockResolvedValue(makeResult("unica"));

    const { result } = setup();

    await act(async () => {
      await result.current.search("padaria", {});
    });

    expect(result.current.result?.items[0]?.title).toBe("unica");
    expect(result.current.loading).toBe(false);
    expect(result.current.error).toBeNull();
  });

  it("erro da busca atual registra a mensagem e limpa o loading (sem regressão)", async () => {
    searchMock.mockReset().mockRejectedValue(new Error("falhou a busca"));

    const { result } = setup();

    await act(async () => {
      await result.current.search("padaria", {});
    });

    expect(result.current.result).toBeNull();
    expect(result.current.error).toBe("falhou a busca");
    expect(result.current.loading).toBe(false);
  });
});
