import { act, renderHook, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { ResolvedTerritory } from "@/core/routing/hooks/useResolveTerritoryFromUrl";
import { useTerritoryPolygon } from "./useTerritoryPolygon";

const mocks = vi.hoisted(() => ({
  getLocationBounds: vi.fn(),
}));

vi.mock("@/core/geospatial/data/officialFeatureServerBoundary", () => ({
  loadOfficialFeatureServerBoundaries: vi.fn(async () => new Map()),
}));

vi.mock("@/core/geospatial/services/BoundaryService", () => ({
  boundaryService: { getLocationBounds: mocks.getLocationBounds },
}));

const RING: [number, number][] = [
  [-12.99, -38.5],
  [-12.98, -38.49],
  [-12.99, -38.5],
];

function locationResolved(id: string): ResolvedTerritory {
  return {
    kind: "location",
    location: { id, name: `Local ${id}` },
  } as unknown as ResolvedTerritory;
}

describe("useTerritoryPolygon — contorno honesto (onda 284B)", () => {
  beforeEach(() => {
    mocks.getLocationBounds.mockReset();
  });

  it("erro de leitura sinaliza hasError, não finge território sem contorno; retry recupera", async () => {
    mocks.getLocationBounds
      .mockRejectedValueOnce(new Error("leitura falhou"))
      .mockResolvedValue({ rings: [RING], center: [-12.985, -38.495] });

    const resolved = locationResolved("loc-erro-retry");
    const { result } = renderHook(() => useTerritoryPolygon(resolved));

    await waitFor(() => expect(result.current.hasError).toBe(true));
    expect(result.current.polygons).toEqual([]);
    expect(result.current.isPartial).toBe(false);
    expect(result.current.isLoading).toBe(false);

    act(() => result.current.retry());

    await waitFor(() => expect(result.current.polygons).toHaveLength(1));
    expect(result.current.hasError).toBe(false);
    expect(result.current.isPartial).toBe(false);
  });

  it("território sem contorno cadastrado é vazio sem erro", async () => {
    mocks.getLocationBounds.mockResolvedValue({
      rings: [],
      center: [-12.985, -38.495],
    });

    const resolved = locationResolved("loc-sem-contorno");
    const { result } = renderHook(() => useTerritoryPolygon(resolved));

    await waitFor(() => expect(result.current.isLoading).toBe(false));
    expect(result.current.polygons).toEqual([]);
    expect(result.current.hasError).toBe(false);
    expect(result.current.isPartial).toBe(false);
  });

  it("grupo com membro sem contorno sinaliza parcial (truncamento visível)", async () => {
    mocks.getLocationBounds.mockImplementation(
      async (member: { id: string }) =>
        member.id === "membro-com"
          ? { rings: [RING], center: [-12.985, -38.495] }
          : { rings: [], center: [-12.9, -38.4] },
    );

    const resolved = {
      kind: "group",
      group: {
        id: "grupo-parcial",
        members: [
          { id: "membro-com", name: "Com Contorno" },
          { id: "membro-sem", name: "Sem Contorno" },
        ],
      },
    } as unknown as ResolvedTerritory;

    const { result } = renderHook(() => useTerritoryPolygon(resolved));

    await waitFor(() => expect(result.current.polygons).toHaveLength(1));
    expect(result.current.isPartial).toBe(true);
    expect(result.current.hasError).toBe(false);
  });
});
