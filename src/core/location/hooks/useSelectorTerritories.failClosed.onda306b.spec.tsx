import { describe, it, expect, vi, beforeEach } from "vitest";
import { renderHook, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { createElement, type ReactNode } from "react";
import { LocationStatus, LocationType } from "../types";

const { findActiveByTypesMock, findAllMock, findByIdsMock, listAllGroupsMock } =
  vi.hoisted(() => ({
    findActiveByTypesMock: vi.fn(),
    findAllMock: vi.fn(),
    findByIdsMock: vi.fn(),
    listAllGroupsMock: vi.fn(),
  }));

vi.mock("@/core/location/repositories/createLocationRepository", () => ({
  createLocationRepository: () => ({
    findActiveByTypes: findActiveByTypesMock,
    findAll: findAllMock,
    findByIds: findByIdsMock,
  }),
}));

vi.mock("@/core/territorial", () => ({
  territorialGroupService: { listAllGroups: listAllGroupsMock },
}));

import { useSelectorTerritories } from "./useSelectorTerritories";

const loc = (overrides: Record<string, unknown> = {}) => ({
  id: "city-1",
  parent_id: null,
  type: LocationType.CITY,
  slug: "salvador",
  name: "Salvador",
  full_name: "Salvador, BA",
  geographic_path: "/br/ba/salvador",
  status: LocationStatus.ACTIVE,
  metadata: { is_selector_active: true },
  created_at: "",
  updated_at: "",
  ...overrides,
});

const group = (overrides: Record<string, unknown> = {}) => ({
  id: "group-1",
  slug: "centro-historico",
  name: "Centro Histórico",
  description: null,
  status: "active",
  anchor_city_id: "city-1",
  metadata: { is_selector_active: true },
  ...overrides,
});

const wrapper = ({ children }: { children: ReactNode }) =>
  createElement(
    QueryClientProvider,
    {
      client: new QueryClient({
        defaultOptions: { queries: { retry: false } },
      }),
    },
    children,
  );

async function run() {
  const { result } = renderHook(() => useSelectorTerritories(), { wrapper });
  await waitFor(() => expect(result.current.isSuccess || result.current.isError).toBe(true));
  return result.current;
}

beforeEach(() => {
  findActiveByTypesMock.mockReset().mockResolvedValue([loc()]);
  findAllMock.mockReset().mockResolvedValue([]);
  findByIdsMock.mockReset().mockResolvedValue([]);
  listAllGroupsMock.mockReset().mockResolvedValue([]);
});

describe("useSelectorTerritories fail-closed (onda 306B)", () => {
  it("cidade e grupo ancorado válidos aparecem com caminho público canônico", async () => {
    listAllGroupsMock.mockResolvedValue([group()]);
    const state = await run();
    expect(state.isSuccess).toBe(true);
    expect(state.data).toEqual([
      expect.objectContaining({ kind: "location", id: "city-1", path: "/ba/salvador" }),
      expect.objectContaining({
        kind: "group",
        id: "group-1",
        path: "/ba/salvador/centro-historico",
      }),
    ]);
    expect(findByIdsMock).not.toHaveBeenCalled();
  });

  it("grupo sem cidade-âncora resolvível não inventa caminho raiz", async () => {
    listAllGroupsMock.mockResolvedValue([group({ anchor_city_id: "missing" })]);
    findByIdsMock.mockResolvedValue([]);
    const state = await run();
    expect(state.data?.map((t) => t.id)).toEqual(["city-1"]);
  });

  it("âncora que não é cidade ou tem caminho inválido exclui o grupo", async () => {
    findActiveByTypesMock.mockResolvedValue([]);
    listAllGroupsMock.mockResolvedValue([group()]);
    findByIdsMock.mockResolvedValue([
      loc({ type: LocationType.NEIGHBORHOOD, slug: "pituba", geographic_path: "/br/ba/salvador/pituba", metadata: {} }),
    ]);
    const state = await run();
    expect(state.data).toEqual([]);
  });

  it("local com slug/caminho inválidos ou divergentes não é apresentado", async () => {
    findActiveByTypesMock.mockResolvedValue([
      loc(),
      loc({ id: "bad-1", slug: "../admin", geographic_path: "/br/ba/../admin" }),
      loc({ id: "bad-2", slug: "outra", geographic_path: "/br/ba/salvador" }),
      loc({ id: "bad-3", slug: "brasilia", geographic_path: "/brasilia/df" }),
      loc({ id: "bad-4", slug: "sem-uf", geographic_path: "/br/bahia/sem-uf" }),
      loc({ id: "bad-5", name: "  ", slug: "vazia", geographic_path: "/br/ba/vazia" }),
    ]);
    const state = await run();
    expect(state.data?.map((t) => t.id)).toEqual(["city-1"]);
  });

  it("grupo com slug de traversal não é apresentado", async () => {
    listAllGroupsMock.mockResolvedValue([group({ slug: "../admin" })]);
    const state = await run();
    expect(state.data?.map((t) => t.id)).toEqual(["city-1"]);
  });

  it("duplicados idênticos deduplicam; duplicado conflitante some (fail-closed)", async () => {
    findActiveByTypesMock.mockResolvedValue([
      loc(),
      loc(),
      loc({ id: "city-2", slug: "lauro", name: "Lauro", geographic_path: "/br/ba/lauro" }),
      loc({ id: "city-2", slug: "outra", name: "Outra", geographic_path: "/br/ba/outra" }),
    ]);
    const state = await run();
    expect(state.data?.map((t) => t.id)).toEqual(["city-1"]);
  });

  it("âncoras repetidas são buscadas uma vez só", async () => {
    findActiveByTypesMock.mockResolvedValue([]);
    listAllGroupsMock.mockResolvedValue([
      group(),
      group({ id: "group-2", slug: "barra", name: "Barra" }),
    ]);
    findByIdsMock.mockResolvedValue([loc({ status: LocationStatus.INACTIVE, metadata: {} })]);
    const state = await run();
    expect(findByIdsMock).toHaveBeenCalledWith(["city-1"]);
    expect(state.data?.map((t) => t.path)).toEqual([
      "/ba/salvador/barra",
      "/ba/salvador/centro-historico",
    ]);
  });

  it("payload não-array é erro, não seletor vazio", async () => {
    listAllGroupsMock.mockResolvedValue(null);
    const state = await run();
    expect(state.isError).toBe(true);
    expect(state.data).toBeUndefined();
  });
});
