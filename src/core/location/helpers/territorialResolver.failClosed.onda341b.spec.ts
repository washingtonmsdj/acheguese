import { beforeEach, describe, expect, it, vi } from "vitest";
import { LocationStatus, LocationType, type Location } from "@/core/location/types";

const { repository } = vi.hoisted(() => ({
  repository: {
    findByPath: vi.fn(),
    findActiveStateByName: vi.fn(),
    findChildren: vi.fn(),
    findAll: vi.fn(),
  },
}));

vi.mock("@/core/location/repositories/createLocationRepository", () => ({
  createLocationRepository: () => repository,
}));

import {
  findSelectableLocalities,
  resolveCityToLocationIds,
  resolveNeighborhoodInCity,
  validateLocationInCity,
} from "./territorialResolver";

const CITY_ID = "city-1";

function location(overrides: Partial<Location>): Location {
  return {
    id: "loc-1",
    parent_id: CITY_ID,
    type: LocationType.NEIGHBORHOOD,
    slug: "centro",
    name: "Centro",
    full_name: "Centro, Salvador, Bahia, Brasil",
    geographic_path: "/br/ba/salvador/centro",
    status: LocationStatus.ACTIVE,
    metadata: {},
    created_at: "2026-01-01T00:00:00.000Z",
    updated_at: "2026-01-01T00:00:00.000Z",
    ...overrides,
  };
}

function pageOf(start: number, count: number, total: number) {
  return {
    locations: Array.from({ length: count }, (_, i) =>
      location({ id: `loc-${start + i}`, slug: `bairro-${start + i}`, name: `Bairro ${start + i}` }),
    ),
    total_count: total,
  };
}

function mockStateAndCity(cityOverrides: Partial<Location> = {}) {
  repository.findByPath.mockImplementation((path: string) => {
    if (path === "/br/ba") {
      return Promise.resolve(
        location({
          id: "state-1",
          parent_id: "country-1",
          type: LocationType.STATE,
          slug: "ba",
          name: "Bahia",
          geographic_path: "/br/ba",
        }),
      );
    }
    if (path === "/br/ba/salvador") {
      return Promise.resolve(
        location({
          id: CITY_ID,
          parent_id: "state-1",
          type: LocationType.CITY,
          slug: "salvador",
          name: "Salvador",
          geographic_path: "/br/ba/salvador",
          ...cityOverrides,
        }),
      );
    }
    return Promise.resolve(null);
  });
}

beforeEach(() => {
  vi.resetAllMocks();
  repository.findChildren.mockResolvedValue({ locations: [], total_count: 0 });
});

describe("findSelectableLocalities fail-closed (onda 341B)", () => {
  it("pagina até total_count em vez de truncar na primeira página", async () => {
    repository.findChildren.mockImplementation((_id: string, opts: { page: number }) =>
      Promise.resolve(pageOf((opts.page - 1) * 1000, opts.page < 3 ? 1000 : 500, 2500)),
    );

    const result = await findSelectableLocalities(CITY_ID);

    expect(result).toHaveLength(2500);
    expect(repository.findChildren).toHaveBeenCalledTimes(3);
  });

  it("total_count maior que o retornado com página seguinte vazia é erro, não território truncado", async () => {
    repository.findChildren
      .mockResolvedValueOnce(pageOf(0, 2, 5))
      .mockResolvedValueOnce({ locations: [], total_count: 5 });

    await expect(findSelectableLocalities(CITY_ID)).rejects.toThrow();
  });

  it("total_count inconsistente entre páginas reprova a leitura", async () => {
    repository.findChildren
      .mockResolvedValueOnce(pageOf(0, 1000, 1500))
      .mockResolvedValueOnce(pageOf(1000, 500, 1400));

    await expect(findSelectableLocalities(CITY_ID)).rejects.toThrow();
  });

  it.each([
    ["id duplicado", [location({}), location({ slug: "outro", name: "Outro" })]],
    ["pai divergente", [location({ parent_id: "outra-cidade" })]],
    ["tipo divergente", [location({ type: LocationType.DISTRICT })]],
    ["inativo", [location({ status: LocationStatus.INACTIVE })]],
    ["nome em branco", [location({ name: "  " })]],
    ["id em branco", [location({ id: " " })]],
  ])("localidade malformada (%s) reprova a leitura inteira", async (_label, locations) => {
    repository.findChildren.mockResolvedValue({ locations, total_count: locations.length });

    await expect(findSelectableLocalities(CITY_ID)).rejects.toThrow();
  });

  it("payload malformado (total_count não inteiro / locations não-array) é erro", async () => {
    repository.findChildren.mockResolvedValue({ locations: [location({})], total_count: 1.5 });
    await expect(findSelectableLocalities(CITY_ID)).rejects.toThrow();

    repository.findChildren.mockResolvedValue({ locations: null, total_count: 0 });
    await expect(findSelectableLocalities(CITY_ID)).rejects.toThrow();
  });

  it("cityId em branco é erro sem consultar o repositório (não vira lista vazia)", async () => {
    await expect(findSelectableLocalities("  ")).rejects.toThrow();
    expect(repository.findChildren).not.toHaveBeenCalled();
  });

  it("sem bairros cai para distritos paginados; ambos vazios provados retornam []", async () => {
    repository.findChildren.mockImplementation((_id: string, opts: { type: LocationType }) =>
      Promise.resolve(
        opts.type === LocationType.DISTRICT
          ? {
              locations: [location({ id: "dist-1", type: LocationType.DISTRICT, slug: "distrito", name: "Distrito" })],
              total_count: 1,
            }
          : { locations: [], total_count: 0 },
      ),
    );
    await expect(findSelectableLocalities(CITY_ID)).resolves.toHaveLength(1);

    repository.findChildren.mockResolvedValue({ locations: [], total_count: 0 });
    await expect(findSelectableLocalities(CITY_ID)).resolves.toEqual([]);
  });

  it("erro do repositório propaga (erro ≠ vazio)", async () => {
    repository.findChildren.mockRejectedValue(new Error("db down"));
    await expect(findSelectableLocalities(CITY_ID)).rejects.toThrow("db down");
  });
});

describe("resolveCityToLocationIds fail-closed (onda 341B)", () => {
  it("erro de leitura propaga em vez de virar cidade não encontrada", async () => {
    repository.findByPath.mockRejectedValue(new Error("db down"));
    await expect(resolveCityToLocationIds("BA", "Salvador")).rejects.toThrow("db down");
  });

  it("entrada em branco não afirma território nem consulta", async () => {
    await expect(resolveCityToLocationIds(" ", "Salvador")).resolves.toBeNull();
    await expect(resolveCityToLocationIds("BA", "!!!")).resolves.toBeNull();
    expect(repository.findByPath).not.toHaveBeenCalled();
  });

  it("cidade com pai divergente do estado resolvido é erro, não território afirmado", async () => {
    mockStateAndCity({ parent_id: "outro-estado" });
    await expect(resolveCityToLocationIds("BA", "Salvador")).rejects.toThrow();
  });

  it("fallback por nome que devolve outro estado é erro", async () => {
    repository.findByPath.mockResolvedValue(null);
    repository.findActiveStateByName.mockResolvedValue(
      location({
        id: "state-2",
        parent_id: "country-1",
        type: LocationType.STATE,
        slug: "se",
        name: "Sergipe",
        geographic_path: "/br/se",
      }),
    );
    await expect(resolveCityToLocationIds("Bahia", "Salvador")).rejects.toThrow();
  });

  it("caminho feliz devolve ids das localidades provadas", async () => {
    mockStateAndCity();
    repository.findChildren.mockResolvedValue(pageOf(0, 2, 2));

    const result = await resolveCityToLocationIds("BA", "Salvador");

    expect(result?.cityId).toBe(CITY_ID);
    expect(result?.localityIds).toEqual(["loc-0", "loc-1"]);
  });
});

describe("resolveNeighborhoodInCity / validateLocationInCity (onda 341B)", () => {
  it("casa bairro sem acento via slug territorial SSOT", async () => {
    mockStateAndCity();
    repository.findChildren.mockResolvedValue({
      locations: [location({ id: "loc-sc", slug: "sao-cristovao", name: "São Cristóvão" })],
      total_count: 1,
    });

    await expect(resolveNeighborhoodInCity("BA", "Salvador", "Sao Cristovao")).resolves.toBe("loc-sc");
  });

  it("nome ambíguo com ids distintos é erro, não o primeiro da lista", async () => {
    mockStateAndCity();
    repository.findChildren.mockResolvedValue({
      locations: [
        location({ id: "loc-a", slug: "centro-a", name: "Centro" }),
        location({ id: "loc-b", slug: "centro-b", name: "Centro" }),
      ],
      total_count: 2,
    });

    await expect(resolveNeighborhoodInCity("BA", "Salvador", "Centro")).rejects.toThrow();
  });

  it("bairro ausente provado é null; erro de leitura propaga", async () => {
    mockStateAndCity();
    repository.findChildren.mockResolvedValue(pageOf(0, 1, 1));
    await expect(resolveNeighborhoodInCity("BA", "Salvador", "Inexistente")).resolves.toBeNull();

    repository.findByPath.mockRejectedValue(new Error("db down"));
    await expect(resolveNeighborhoodInCity("BA", "Salvador", "Centro")).rejects.toThrow("db down");
  });

  it("validate: dentro/fora provados; erro propaga em vez de afirmar fora", async () => {
    mockStateAndCity();
    repository.findChildren.mockResolvedValue(pageOf(0, 1, 1));
    await expect(validateLocationInCity("loc-0", "BA", "Salvador")).resolves.toBe(true);
    await expect(validateLocationInCity("loc-x", "BA", "Salvador")).resolves.toBe(false);
    await expect(validateLocationInCity(" ", "BA", "Salvador")).resolves.toBe(false);

    repository.findByPath.mockRejectedValue(new Error("db down"));
    await expect(validateLocationInCity("loc-0", "BA", "Salvador")).rejects.toThrow("db down");
  });
});
