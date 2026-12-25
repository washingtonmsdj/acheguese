import { renderHook, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, expect, it, vi } from "vitest";
import { useLaunchTerritory } from "./useLaunchTerritory";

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
