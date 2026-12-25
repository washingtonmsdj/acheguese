import { describe, expect, it } from "vitest";
import { renderHook } from "@testing-library/react";
import { useMapClustering } from "./useMapClustering";
import { ClusteringService } from "../services/ClusteringService";
import type { BoundingBox, MapMarker } from "../types/core";

const bounds: BoundingBox = [-180, -90, 180, 90];

function marker(id: string, latitude: number, longitude: number): MapMarker {
  return {
    id,
    type: "business",
    coordinates: { latitude, longitude },
    title: id,
    status: "active",
  } as MapMarker;
}

function ids(clusters: ReturnType<typeof useMapClustering>["clusters"]): string[] {
  return clusters
    .map((cluster) => cluster.properties.marker?.id)
    .filter((id): id is string => Boolean(id))
    .sort();
}

describe("useMapClustering (onda 299B)", () => {
  it("instâncias simultâneas não se atropelam nem se apagam", () => {
    const a = renderHook(() =>
      useMapClustering({ markers: [marker("a1", -12.97, -38.5)], bounds, zoom: 18 }),
    );
    const b = renderHook(() =>
      useMapClustering({ markers: [marker("b1", -23.55, -46.63)], bounds, zoom: 18 }),
    );

    // O segundo mapa não pode trocar os marcadores do primeiro (singleton global).
    expect(ids(a.result.current.clusters)).toEqual(["a1"]);
    expect(ids(b.result.current.clusters)).toEqual(["b1"]);

    // Desmontar um mapa não pode limpar o clustering do outro.
    b.unmount();
    a.rerender();
    expect(ids(a.result.current.clusters)).toEqual(["a1"]);
    expect(a.result.current.isReady).toBe(true);
  });

  it("troca de marcadores reflete de imediato, sem cluster stale", () => {
    const { result, rerender } = renderHook(
      ({ markers }: { markers: MapMarker[] }) =>
        useMapClustering({ markers, bounds, zoom: 18 }),
      { initialProps: { markers: [marker("old", -12.97, -38.5)] } },
    );
    expect(ids(result.current.clusters)).toEqual(["old"]);

    rerender({ markers: [marker("new", -12.98, -38.51)] });
    expect(ids(result.current.clusters)).toEqual(["new"]);

    rerender({ markers: [] });
    expect(result.current.clusters).toEqual([]);
    expect(result.current.isReady).toBe(false);
  });

  it("coordenada finita fora de WGS84 não entra no cluster nem no fallback", () => {
    const markers = [marker("ok", -12.97, -38.5), marker("bad", 999, -38.5), marker("bad2", -12.97, 999)];
    const clustered = renderHook(() => useMapClustering({ markers, bounds, zoom: 18 }));
    expect(ids(clustered.result.current.clusters)).toEqual(["ok"]);

    const fallback = renderHook(() =>
      useMapClustering({ markers, bounds: null, zoom: 18 }),
    );
    expect(ids(fallback.result.current.clusters)).toEqual(["ok"]);
  });

  it("serviço só com marcadores inválidos não afirma ter marcadores", () => {
    const service = new ClusteringService();
    service.load([marker("bad", Number.NaN, -38.5), marker("bad2", 999, 999)]);
    expect(service.hasMarkers()).toBe(false);
    expect(service.getClusters(bounds, 18)).toEqual([]);
  });
});
