import { renderHook, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, expect, it, vi } from "vitest";
import { useLaunchTerritory } from "./useLaunchTerritory";
import { clearTerritoryResolutions } from "./useResolveTerritoryFromUrl";

const repo = vi.hoisted(() => ({ findByPath: vi.fn() }));
const groups = vi.hoisted(() => ({
  getGroupBySlugAndCity: vi.fn(),
  getGroupWithMembers: vi.fn(),
}));
vi.mock("@/core/location/repositories/createLocationRepository", () => ({
  createLocationRepository: () => repo,
}));
vi.mock("@/core/territorial", () => ({ territorialGroupService: groups }));

const city = { id: "ssa", name: "Salvador", status: "active", metadata: { public_navigation: true } };
const group = { id: "cna", slug: "complexo-do-nordeste-de-amaralina", name: "Complexo", status: "active", metadata: { public_navigation: true } };

beforeEach(() => {
  clearTerritoryResolutions();
  vi.clearAllMocks();
  repo.findByPath.mockImplementation(async (path: string) => (path === "/br/ba/salvador" ? city : null));
  groups.getGroupBySlugAndCity.mockResolvedValue(group);
  groups.getGroupWithMembers.mockResolvedValue({ ...group, members: [{ id: "sc", name: "Santa Cruz" }] });
});

it("resolve o território no ar sem território na URL e sem GPS", async () => {
  const { result } = renderHook(() => useLaunchTerritory(), { wrapper: MemoryRouter });

  // Antes de resolver é "carregando", nunca vazio.
  expect(result.current).toMatchObject({ resolved: null, isLoading: true, isError: false });
  await waitFor(() => expect(result.current.isLoading).toBe(false));
  expect(result.current.resolved?.kind).toBe("group");
});

it("desligado, não consulta nem fica carregando", () => {
  const { result } = renderHook(() => useLaunchTerritory({ enabled: false }), { wrapper: MemoryRouter });
  expect(result.current).toEqual({ resolved: null, isLoading: false, isError: false });
  expect(repo.findByPath).not.toHaveBeenCalled();
});

it("telas abertas juntas dividem a consulta, e a tela seguinte já abre resolvida", async () => {
  const layout = renderHook(() => useLaunchTerritory(), { wrapper: MemoryRouter });
  const page = renderHook(() => useLaunchTerritory(), { wrapper: MemoryRouter });
  await waitFor(() => expect(page.result.current.resolved?.kind).toBe("group"));
  await waitFor(() => expect(layout.result.current.resolved?.kind).toBe("group"));
  expect(groups.getGroupBySlugAndCity).toHaveBeenCalledTimes(1);

  const next = renderHook(() => useLaunchTerritory(), { wrapper: MemoryRouter });
  expect(next.result.current).toMatchObject({ isLoading: false, isError: false });
  expect(next.result.current.resolved?.kind).toBe("group");
  expect(groups.getGroupBySlugAndCity).toHaveBeenCalledTimes(1);
});

it.each([
  ["falha", () => repo.findByPath.mockRejectedValue(new Error("fora do ar"))],
  ["não encontrado", () => repo.findByPath.mockResolvedValue(null)],
])("%s não fica guardado: a próxima tela pergunta de novo", async (_name, arrange) => {
  arrange();
  const first = renderHook(() => useLaunchTerritory(), { wrapper: MemoryRouter });
  await waitFor(() => expect(first.result.current.isLoading).toBe(false));
  const calls = repo.findByPath.mock.calls.length;

  const second = renderHook(() => useLaunchTerritory(), { wrapper: MemoryRouter });
  await waitFor(() => expect(second.result.current.isLoading).toBe(false));
  expect(repo.findByPath.mock.calls.length).toBeGreaterThan(calls);
});
