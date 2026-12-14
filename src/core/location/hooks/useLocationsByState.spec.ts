import { describe, it, expect, vi, beforeEach } from "vitest";
import { renderHook, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { createElement, type ReactNode } from "react";
import { LocationStatus, LocationType } from "../types";

const findAllMock = vi.fn();
const findChildrenMock = vi.fn();
const findActiveByTypesAndPathPrefixMock = vi.fn();

vi.mock("../repositories/createLocationRepository", () => ({
  createLocationRepository: () => ({
    findAll: findAllMock,
    findChildren: findChildrenMock,
    findActiveByTypesAndPathPrefix: findActiveByTypesAndPathPrefixMock,
  }),
}));

import { useDistrictsByCity, useLocationsByState } from "./useLocationsByState";

const loc = (overrides: Record<string, unknown>) => ({
  id: "id",
  parent_id: null,
  type: LocationType.CITY,
  slug: "slug",
  name: "name",
  full_name: "full",
  geographic_path: "/br/ba/salvador",
  status: LocationStatus.ACTIVE,
  metadata: {},
  created_at: "",
  updated_at: "",
  ...overrides,
});

const wrapper = ({ children }: { children: ReactNode }) =>
  createElement(
    QueryClientProvider,
    { client: new QueryClient({ defaultOptions: { queries: { retry: false } } }) },
    children,
  );

beforeEach(() => {
  findAllMock.mockReset();
  findChildrenMock.mockReset();
  findActiveByTypesAndPathPrefixMock.mockReset();
});

describe("useLocationsByState/useDistrictsByCity sem findAll (#305)", () => {
  it("cidades do estado via prefixo no servidor", async () => {
    findActiveByTypesAndPathPrefixMock.mockResolvedValueOnce([
      loc({ id: "salvador" }),
      loc({ id: "fora", geographic_path: "/br/sp/sao-paulo" }),
    ]);
    const { result } = renderHook(() => useLocationsByState("BA"), { wrapper });
    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(result.current.data?.map((l) => l.id)).toEqual(["salvador"]);
    expect(findActiveByTypesAndPathPrefixMock).toHaveBeenCalledWith(
      [LocationType.CITY],
      "/br/ba/",
    );
    expect(findAllMock).not.toHaveBeenCalled();
  });

  it("bairros são filhos diretos paginados, sem varrer a tabela", async () => {
    findChildrenMock.mockResolvedValueOnce({
      locations: [loc({ id: "pituba", type: LocationType.NEIGHBORHOOD, parent_id: "city-1" })],
      total_count: 1,
    });
    const { result } = renderHook(() => useDistrictsByCity("city-1"), { wrapper });
    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(result.current.data?.map((l) => l.id)).toEqual(["pituba"]);
    expect(findChildrenMock).toHaveBeenCalledWith(
      "city-1",
      expect.objectContaining({ type: LocationType.NEIGHBORHOOD, status: LocationStatus.ACTIVE }),
    );
    expect(findAllMock).not.toHaveBeenCalled();
  });

  it("sem neighborhoods cai para districts filhos", async () => {
    findChildrenMock
      .mockResolvedValueOnce({ locations: [], total_count: 0 })
      .mockResolvedValueOnce({
        locations: [loc({ id: "distrito", type: LocationType.DISTRICT, parent_id: "city-2" })],
        total_count: 1,
      });
    const { result } = renderHook(() => useDistrictsByCity("city-2"), { wrapper });
    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(result.current.data?.map((l) => l.id)).toEqual(["distrito"]);
    expect(findChildrenMock).toHaveBeenCalledTimes(2);
  });
});
