import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  findByPath: vi.fn(),
  findSelectableLocalities: vi.fn(),
  findGroupsContainingLocation: vi.fn(),
}));

vi.mock("@tanstack/react-query", () => ({
  useQuery: (options: unknown) => options,
}));
vi.mock("@/core/routing/config/territory", () => ({
  TERRITORY_CONFIG: { launch: { country: "br", state: "ba", city: "salvador" } },
}));
vi.mock("@/core/territorial", () => ({
  territorialGroupService: {
    findGroupsContainingLocation: mocks.findGroupsContainingLocation,
  },
}));
vi.mock("@/core/location/repositories/createLocationRepository", () => ({
  createLocationRepository: () => ({ findByPath: mocks.findByPath }),
}));
vi.mock("@/core/location/helpers/territorialResolver", () => ({
  findSelectableLocalities: mocks.findSelectableLocalities,
}));

import { useTerritoryOptions } from "./useTerritoryOptions";

type QueryFn = () => Promise<unknown>;

function useQueryFn(anchorCityId?: string): QueryFn {
  return (useTerritoryOptions(anchorCityId) as unknown as { queryFn: QueryFn }).queryFn;
}

const anchor = { id: "city-1", type: "city", status: "active", name: "Salvador" };
const district = {
  id: "loc-1",
  type: "neighborhood",
  status: "active",
  name: "  Pituba ",
};

beforeEach(() => {
  vi.clearAllMocks();
  mocks.findByPath.mockResolvedValue(anchor);
  mocks.findSelectableLocalities.mockResolvedValue([district]);
  mocks.findGroupsContainingLocation.mockResolvedValue([]);
});

describe("useTerritoryOptions fail-closed (onda340b)", () => {
  it("cidade âncora não resolvida é erro, não lista vazia", async () => {
    mocks.findByPath.mockResolvedValue(null);
    await expect(useQueryFn()()).rejects.toThrow(/âncora/i);
    expect(mocks.findSelectableLocalities).not.toHaveBeenCalled();
  });

  it.each([
    ["id em branco", { ...anchor, id: "  " }],
    ["tipo não-cidade", { ...anchor, type: "neighborhood" }],
    ["inativa", { ...anchor, status: "inactive" }],
    ["status string inventada", { ...anchor, status: "ACTIVE" }],
  ])("âncora %s reprova a leitura", async (_label, value) => {
    mocks.findByPath.mockResolvedValue(value);
    await expect(useQueryFn()()).rejects.toThrow(/âncora/i);
  });

  it.each([
    ["não-array", { locations: [] }],
    ["id em branco", [{ ...district, id: " " }]],
    ["nome em branco", [{ ...district, name: "  " }]],
    ["inativo", [{ ...district, status: "inactive" }]],
    ["tipo cidade", [{ ...district, type: "city" }]],
    [
      "duplicado ambíguo",
      [district, { ...district, name: "Outro" }],
    ],
  ])("localidade %s reprova em vez de virar opção", async (_label, value) => {
    mocks.findSelectableLocalities.mockResolvedValue(value);
    await expect(useQueryFn()()).rejects.toThrow(/territ/i);
  });

  it.each([
    ["não-array", null],
    ["ativo sem nome", [{ id: "g1", status: "active", name: " " }]],
    ["ativo sem id", [{ id: "", status: "active", name: "Grupo" }]],
  ])("grupo %s reprova em vez de virar opção", async (_label, value) => {
    mocks.findGroupsContainingLocation.mockResolvedValue(value);
    await expect(useQueryFn()()).rejects.toThrow(/territ/i);
  });

  it("grupo duplicado com rótulos divergentes é ambíguo e reprova", async () => {
    mocks.findSelectableLocalities.mockResolvedValue([
      district,
      { ...district, id: "loc-2", name: "Barra" },
    ]);
    mocks.findGroupsContainingLocation
      .mockResolvedValueOnce([{ id: "g1", status: "active", name: "Orla" }])
      .mockResolvedValueOnce([{ id: "g1", status: "active", name: "Centro" }]);
    await expect(useQueryFn()()).rejects.toThrow(/territ/i);
  });

  it("válido: grupos ativos deduplicados + localidades, rótulos aparados", async () => {
    mocks.findGroupsContainingLocation.mockResolvedValue([
      { id: "g1", status: "active", name: " Orla " },
      { id: "g2", status: "inactive", name: "Oculto" },
    ]);
    await expect(useQueryFn()()).resolves.toEqual([
      { ref_id: "g1", label: "Orla", type: "group" },
      { ref_id: "loc-1", label: "Pituba", type: "location" },
    ]);
    expect(mocks.findByPath).toHaveBeenCalledWith("/br/ba/salvador");
  });

  it("âncora informada é usada aparada sem consultar o path", async () => {
    await useQueryFn(" city-9 ")();
    expect(mocks.findByPath).not.toHaveBeenCalled();
    expect(mocks.findSelectableLocalities).toHaveBeenCalledWith("city-9");
  });

  it("vazio provado (âncora ok, zero localidades) segue vazio legítimo", async () => {
    mocks.findSelectableLocalities.mockResolvedValue([]);
    await expect(useQueryFn()()).resolves.toEqual([]);
  });
});
