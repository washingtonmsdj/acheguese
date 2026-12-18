/**
 * Onda 13 — portão anti-obsoleto no fetch de entidades por viewport.
 *
 * O `MapaPageV4` chama `fetchByBounds` a cada pan/zoom e o hook
 * aplicava o resultado sem guarda nenhuma: a busca lenta dos bounds
 * anteriores resolvia depois da dos bounds atuais e sobrescrevia os
 * marcadores da camada — o mapa exibia entidades da área antiga.
 * O `finally` da busca velha ainda apagava o loading da busca nova, e
 * `clearLayer` não invalidava a busca em voo: a resposta tardia
 * repovoava a camada que tinha acabado de ser limpa.
 *
 * A maquinaria de `AbortController` do hook era letra morta: nenhum
 * controller era registrado no mapa (e o tipo `LayerFetcher` nem
 * aceita `signal`), então o "cancelamento" nunca cancelava nada.
 */
import { act, renderHook } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import type { BoundingBox, MapMarker } from "../types/core";
import {
  useMapViewportFetch,
  type LayerFetchResult,
  type LayerFetcher,
} from "./useMapViewportFetch";

function deferred<T>() {
  let resolve!: (v: T) => void;
  let reject!: (e: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

const marker = (id: string): MapMarker => ({
  id,
  type: "business",
  coordinates: { latitude: -12.97, longitude: -38.5 },
  title: id,
  status: "active",
});

const BOUNDS_A: BoundingBox = [-38.6, -13.05, -38.55, -13.0];
const BOUNDS_B: BoundingBox = [-38.45, -12.95, -38.4, -12.9];

/** Espera o debounce (5ms) disparar e a busca começar. */
async function flushDebounce() {
  await act(async () => {
    await new Promise((r) => setTimeout(r, 25));
  });
}

function setup(fetcher: LayerFetcher, onError?: (k: string, e: Error) => void) {
  return renderHook(() =>
    useMapViewportFetch({
      fetchers: { businesses: fetcher },
      debounceMs: 5,
      minZoom: 10,
      onError: onError as never,
    }),
  );
}

describe("useMapViewportFetch — fetch por viewport com portão (onda 13)", () => {
  it("resposta lenta dos bounds anteriores não sobrescreve os marcadores dos bounds atuais", async () => {
    const slow = deferred<LayerFetchResult>();
    const fast = deferred<LayerFetchResult>();
    const fetcher = vi
      .fn<LayerFetcher>()
      .mockReturnValueOnce(slow.promise)
      .mockReturnValueOnce(fast.promise);

    const { result } = setup(fetcher);

    act(() => {
      result.current.fetchByBounds(BOUNDS_A, 12);
    });
    await flushDebounce();
    expect(fetcher).toHaveBeenCalledTimes(1);
    expect(fetcher).toHaveBeenLastCalledWith(BOUNDS_A);

    act(() => {
      result.current.fetchByBounds(BOUNDS_B, 12);
    });
    await flushDebounce();
    expect(fetcher).toHaveBeenCalledTimes(2);
    expect(fetcher).toHaveBeenLastCalledWith(BOUNDS_B);

    await act(async () => {
      fast.resolve({ markers: [marker("atual")], truncated: false });
      await fast.promise;
    });
    expect(result.current.layerData.businesses?.map((m) => m.id)).toEqual([
      "atual",
    ]);

    // A lenta resolve depois: não pode trocar os marcadores exibidos.
    await act(async () => {
      slow.resolve({ markers: [marker("velho")], truncated: false });
      await slow.promise;
    });
    expect(result.current.layerData.businesses?.map((m) => m.id)).toEqual([
      "atual",
    ]);
  });

  it("finally da busca velha não apaga o loading da busca nova em voo", async () => {
    const slow = deferred<LayerFetchResult>();
    const fast = deferred<LayerFetchResult>();
    const fetcher = vi
      .fn<LayerFetcher>()
      .mockReturnValueOnce(slow.promise)
      .mockReturnValueOnce(fast.promise);

    const { result } = setup(fetcher);

    act(() => {
      result.current.fetchByBounds(BOUNDS_A, 12);
    });
    await flushDebounce();
    act(() => {
      result.current.fetchByBounds(BOUNDS_B, 12);
    });
    await flushDebounce();
    expect(result.current.loadingLayers.has("businesses")).toBe(true);

    // A velha resolve primeiro: a camada continua carregando (busca nova em voo).
    await act(async () => {
      slow.resolve({ markers: [marker("velho")], truncated: false });
      await slow.promise;
    });
    expect(result.current.loadingLayers.has("businesses")).toBe(true);
    expect(result.current.layerData.businesses).toBeUndefined();

    await act(async () => {
      fast.resolve({ markers: [marker("atual")], truncated: false });
      await fast.promise;
    });
    expect(result.current.loadingLayers.has("businesses")).toBe(false);
    expect(result.current.layerData.businesses?.map((m) => m.id)).toEqual([
      "atual",
    ]);
  });

  it("clearLayer com busca em voo: resposta tardia não repovoa a camada limpa", async () => {
    const pending = deferred<LayerFetchResult>();
    const fetcher = vi.fn<LayerFetcher>().mockReturnValueOnce(pending.promise);

    const { result } = setup(fetcher);

    act(() => {
      result.current.fetchByBounds(BOUNDS_A, 12);
    });
    await flushDebounce();
    expect(fetcher).toHaveBeenCalledTimes(1);

    act(() => {
      result.current.clearLayer("businesses");
    });

    await act(async () => {
      pending.resolve({ markers: [marker("tardio")], truncated: false });
      await pending.promise;
    });
    expect(result.current.layerData.businesses).toBeUndefined();
    expect(result.current.loadingLayers.has("businesses")).toBe(false);
  });

  it("erro tardio da busca velha não registra erro nem chama onError", async () => {
    const slow = deferred<LayerFetchResult>();
    const fast = deferred<LayerFetchResult>();
    const onError = vi.fn();
    const fetcher = vi
      .fn<LayerFetcher>()
      .mockReturnValueOnce(slow.promise)
      .mockReturnValueOnce(fast.promise);

    const { result } = setup(fetcher, onError);

    act(() => {
      result.current.fetchByBounds(BOUNDS_A, 12);
    });
    await flushDebounce();
    act(() => {
      result.current.fetchByBounds(BOUNDS_B, 12);
    });
    await flushDebounce();

    await act(async () => {
      fast.resolve({ markers: [marker("atual")], truncated: false });
      await fast.promise;
    });
    await act(async () => {
      slow.reject(new Error("rede lenta falhou"));
      await slow.promise.catch(() => undefined);
    });

    expect(result.current.errors.businesses).toBeUndefined();
    expect(onError).not.toHaveBeenCalled();
    expect(result.current.layerData.businesses?.map((m) => m.id)).toEqual([
      "atual",
    ]);
  });

  it("busca atual aplica marcadores e limpa o loading (sem regressão)", async () => {
    const fetcher = vi
      .fn<LayerFetcher>()
      .mockResolvedValue({ markers: [marker("b1"), marker("b2")], truncated: false });

    const { result } = setup(fetcher);

    act(() => {
      result.current.fetchByBounds(BOUNDS_A, 12);
    });
    await flushDebounce();
    await act(async () => {
      await new Promise((r) => setTimeout(r, 10));
    });

    expect(result.current.layerData.businesses?.map((m) => m.id)).toEqual([
      "b1",
      "b2",
    ]);
    expect(result.current.loadingLayers.has("businesses")).toBe(false);
    expect(result.current.errors.businesses).toBeUndefined();
  });
});

describe("useMapViewportFetch — camada honesta: erro≠vazio, refetch, truncamento (onda 280)", () => {
  it("erro registra errors sem fingir área vazia; refetchLayer (retry) recupera", async () => {
    const fetcher = vi
      .fn<LayerFetcher>()
      .mockRejectedValueOnce(new Error("rede caiu"))
      .mockResolvedValueOnce({ markers: [marker("b1")], truncated: false });
    const { result } = setup(fetcher);

    act(() => result.current.fetchByBounds(BOUNDS_A, 12));
    await flushDebounce();
    await act(async () => { await new Promise((r) => setTimeout(r, 10)); });

    // Erro ≠ vazio: sem layerData (não é [] de área sem entidades).
    expect(result.current.errors.businesses).toBeTruthy();
    expect(result.current.layerData.businesses).toBeUndefined();

    act(() => result.current.refetchLayer("businesses"));
    await act(async () => { await new Promise((r) => setTimeout(r, 10)); });

    expect(fetcher).toHaveBeenCalledTimes(2);
    expect(fetcher).toHaveBeenLastCalledWith(BOUNDS_A);
    expect(result.current.errors.businesses).toBeUndefined();
    expect(result.current.layerData.businesses?.map((m) => m.id)).toEqual(["b1"]);
  });

  it("área vazia de verdade é [] sem erro", async () => {
    const fetcher = vi.fn<LayerFetcher>()
      .mockResolvedValue({ markers: [], truncated: false });
    const { result } = setup(fetcher);
    act(() => result.current.fetchByBounds(BOUNDS_A, 12));
    await flushDebounce();
    await act(async () => { await new Promise((r) => setTimeout(r, 10)); });
    expect(result.current.layerData.businesses).toEqual([]);
    expect(result.current.errors.businesses).toBeUndefined();
  });

  it("reativar após clearLayer refaz a busca nos últimos bounds sem mover o mapa", async () => {
    const fetcher = vi.fn<LayerFetcher>()
      .mockResolvedValue({ markers: [marker("b1")], truncated: false });
    const { result } = setup(fetcher);
    act(() => result.current.fetchByBounds(BOUNDS_B, 12));
    await flushDebounce();
    await act(async () => { await new Promise((r) => setTimeout(r, 10)); });
    expect(result.current.layerData.businesses).toHaveLength(1);

    act(() => result.current.clearLayer("businesses")); // desligar camada
    expect(result.current.layerData.businesses).toBeUndefined();

    act(() => result.current.refetchLayer("businesses")); // reativar
    await act(async () => { await new Promise((r) => setTimeout(r, 10)); });
    expect(fetcher).toHaveBeenCalledTimes(2);
    expect(fetcher).toHaveBeenLastCalledWith(BOUNDS_B);
    expect(result.current.layerData.businesses?.map((m) => m.id)).toEqual(["b1"]);
  });

  it("truncamento é exposto e limpo ao desligar a camada", async () => {
    const fetcher = vi.fn<LayerFetcher>()
      .mockResolvedValue({ markers: [marker("b1")], truncated: true });
    const { result } = setup(fetcher);
    act(() => result.current.fetchByBounds(BOUNDS_A, 12));
    await flushDebounce();
    await act(async () => { await new Promise((r) => setTimeout(r, 10)); });
    expect(result.current.truncatedLayers.has("businesses")).toBe(true);

    act(() => result.current.clearLayer("businesses"));
    expect(result.current.truncatedLayers.has("businesses")).toBe(false);
    expect(result.current.errors.businesses).toBeUndefined();
  });
});
