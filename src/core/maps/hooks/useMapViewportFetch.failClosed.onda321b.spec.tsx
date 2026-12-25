/**
 * Onda 321B — useMapViewportFetch fail-closed.
 *
 * Defeitos: bounds fora do WGS84/NaN/Infinity e zoom NaN iam direto aos
 * fetchers (zoom NaN furava o minZoom); debounce pendente repovoava camada
 * limpa via clearLayer e disparava após zoom-out abaixo do minZoom;
 * resultado não-array virava dado da camada; erro mantinha marcadores do
 * território anterior como se fossem dos bounds atuais (o MapaPageV4 nem
 * lê `errors`); clearLayer deixava erro stale.
 */
import { act, renderHook } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import type { BoundingBox, MapMarker } from "../types/core";
import { useMapViewportFetch, type LayerFetcher } from "./useMapViewportFetch";

const marker = (id: string): MapMarker => ({
  id,
  type: "business",
  coordinates: { latitude: -12.97, longitude: -38.5 },
  title: id,
  status: "active",
});

const BOUNDS: BoundingBox = [-38.6, -13.05, -38.55, -13.0];

async function flush(ms = 30) {
  await act(async () => {
    await new Promise((r) => setTimeout(r, ms));
  });
}

function setup(
  fetcher: LayerFetcher,
  opts: { debounceMs?: number; minZoom?: number; onError?: never } = {},
) {
  return renderHook(() =>
    useMapViewportFetch({
      fetchers: { businesses: fetcher },
      debounceMs: opts.debounceMs ?? 5,
      minZoom: opts.minZoom ?? 10,
      onError: opts.onError,
    }),
  );
}

describe("useMapViewportFetch — fail-closed (onda 321B)", () => {
  it.each([
    ["NaN", [Number.NaN, -13, -38.5, -12.9]],
    ["Infinity", [-Infinity, -13, Infinity, -12.9]],
    ["latitude fora do WGS84", [-38.6, -13, -38.5, 999]],
    ["longitude fora do WGS84", [-999, -13, -38.5, -12.9]],
    ["west >= east", [-38.5, -13, -38.6, -12.9]],
    ["south >= north", [-38.6, -12.9, -38.5, -13]],
    ["string coagida", ["-38.6", -13, -38.5, -12.9]],
    ["ausente", null],
  ])("bounds inválidos (%s) nunca chegam ao fetcher", async (_label, bounds) => {
    const fetcher = vi.fn(async () => ({ markers: [marker("a")], truncated: false }));
    const { result } = setup(fetcher as never);
    act(() => result.current.fetchByBounds(bounds as never, 13));
    await flush();
    expect(fetcher).not.toHaveBeenCalled();
    expect(result.current.layerData.businesses).toBeUndefined();
  });

  it.each([Number.NaN, Infinity, -Infinity, "13", null])(
    "zoom inválido (%s) não fura o minZoom",
    async (zoom) => {
      const fetcher = vi.fn(async () => ({ markers: [marker("a")], truncated: false }));
      const { result } = setup(fetcher as never);
      act(() => result.current.fetchByBounds(BOUNDS, zoom as never));
      await flush();
      expect(fetcher).not.toHaveBeenCalled();
    },
  );

  it("minZoom/debounce inválidos caem no padrão seguro, não desativam o portão", async () => {
    const fetcher = vi.fn(async () => ({ markers: [marker("a")], truncated: false }));
    const { result } = setup(fetcher as never, {
      debounceMs: Number.NaN,
      minZoom: Number.NaN,
    });
    act(() => result.current.fetchByBounds(BOUNDS, 5));
    await flush(60);
    expect(fetcher).not.toHaveBeenCalled();
  });

  it("debounce pendente não repovoa camada limpa com clearLayer", async () => {
    const fetcher = vi.fn(async () => ({ markers: [marker("a")], truncated: false }));
    const { result } = setup(fetcher as never, { debounceMs: 20 });
    act(() => result.current.fetchByBounds(BOUNDS, 13));
    act(() => result.current.clearLayer("businesses"));
    await flush(60);
    expect(fetcher).not.toHaveBeenCalled();
    expect(result.current.layerData.businesses).toBeUndefined();
  });

  it("zoom-out abaixo do minZoom cancela o debounce pendente", async () => {
    const fetcher = vi.fn(async () => ({ markers: [marker("a")], truncated: false }));
    const { result } = setup(fetcher as never, { debounceMs: 20 });
    act(() => result.current.fetchByBounds(BOUNDS, 13));
    act(() => result.current.fetchByBounds(BOUNDS, 5));
    await flush(60);
    expect(fetcher).not.toHaveBeenCalled();
  });

  it.each([null, undefined, {}, "marcadores", 42])(
    "resultado não-array (%s) é erro, nunca dado da camada",
    async (payload) => {
      const onError = vi.fn();
      const fetcher = vi.fn(async () => payload);
      const { result } = setup(fetcher as never, { onError: onError as never });
      act(() => result.current.fetchByBounds(BOUNDS, 13));
      await flush();
      expect(result.current.layerData.businesses).toBeUndefined();
      expect(result.current.errors.businesses).toBeTruthy();
      expect(onError).toHaveBeenCalledTimes(1);
      expect(result.current.loadingLayers.has("businesses")).toBe(false);
    },
  );

  it("erro remove marcadores do território anterior e clearLayer limpa o erro", async () => {
    let fail = false;
    const fetcher = vi.fn(async () => {
      if (fail) throw new Error("rede caiu");
      return { markers: [marker("a")], truncated: false };
    });
    const { result } = setup(fetcher as never);
    act(() => result.current.fetchByBounds(BOUNDS, 13));
    await flush();
    expect(result.current.layerData.businesses).toHaveLength(1);

    fail = true;
    act(() => result.current.fetchByBounds([-38.45, -12.95, -38.4, -12.9], 13));
    await flush();
    expect(result.current.layerData.businesses).toBeUndefined();
    expect(result.current.errors.businesses).toContain("rede caiu");

    act(() => result.current.clearLayer("businesses"));
    expect(result.current.errors.businesses).toBeUndefined();
  });

  it("AbortError da busca atual é erro honesto, não vazio silencioso", async () => {
    const fetcher = vi.fn(async () => {
      const err = new Error("abortado");
      err.name = "AbortError";
      throw err;
    });
    const { result } = setup(fetcher as never);
    act(() => result.current.fetchByBounds(BOUNDS, 13));
    await flush();
    expect(result.current.layerData.businesses).toBeUndefined();
    expect(result.current.errors.businesses).toBeTruthy();
  });

  it("bounds/zoom válidos seguem buscando (sem regressão)", async () => {
    const fetcher = vi.fn(async () => ({ markers: [marker("a")], truncated: false }));
    const { result } = setup(fetcher as never);
    act(() => result.current.fetchByBounds(BOUNDS, 13));
    await flush();
    expect(fetcher).toHaveBeenCalledWith(BOUNDS);
    expect(result.current.layerData.businesses).toHaveLength(1);
    expect(result.current.errors.businesses).toBeUndefined();
  });
});
