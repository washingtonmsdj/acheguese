import { afterEach, describe, expect, it, vi } from "vitest";
import { locationContextStore } from "@/core/location/stores/LocationContextStore";
import type { ILocationRepository } from "@/core/location/repositories/ILocationRepository";
import { LocationStatus, LocationType, type Location } from "@/core/location/types";
import { AdContextService } from "../AdContextService";

// O repositório real (Supabase) nunca é usado: cada teste injeta o seu fake.
// O singleton do módulo só precisa de um objeto inerte ao ser criado no import.
vi.mock("@/core/location/repositories/createLocationRepository", () => ({
  createLocationRepository: () => ({}),
}));

function location(
  id: string,
  type: LocationType,
  parent_id: string | null,
): Location {
  return {
    id,
    parent_id,
    type,
    slug: id,
    name: id,
    full_name: id,
    geographic_path: `/br/ba/salvador/${id}`,
    status: LocationStatus.ACTIVE,
    metadata: {},
    created_at: "2026-12-01T00:00:00.000Z",
    updated_at: "2026-12-01T00:00:00.000Z",
  };
}

const neighborhood = location("bairro-1", LocationType.NEIGHBORHOOD, "cidade-1");
const city = location("cidade-1", LocationType.CITY, "estado-1");

function repository(
  overrides: Partial<ILocationRepository> = {},
): ILocationRepository {
  return {
    findById: vi.fn(async () => neighborhood),
    findByPath: vi.fn(async () => null),
    findBySlugWithinParent: vi.fn(async () => null),
    findAncestors: vi.fn(async () => [city]),
    findDescendants: vi.fn(async () => ({ locations: [], total_count: 0 })),
    findChildren: vi.fn(async () => ({ locations: [], total_count: 0 })),
    findAll: vi.fn(async () => []),
    ...overrides,
  };
}

afterEach(() => {
  locationContextStore.clearActiveTerritory();
});

describe("AdContextService — cidade-pai desconhecida ≠ ausente (onda301a)", () => {
  it("propaga erro da leitura de ancestrais em vez de parent_city_id null", async () => {
    locationContextStore.setActiveLocation(neighborhood);
    const service = new AdContextService(
      repository({
        findAncestors: vi.fn(async () => {
          throw new Error("falha de rede ao ler ancestrais");
        }),
      }),
    );

    await expect(service.buildContext()).rejects.toThrow(
      "falha de rede ao ler ancestrais",
    );
  });

  it("propaga localidade não encontrada em vez de contexto sem cidade-pai", async () => {
    locationContextStore.setActiveLocation(neighborhood);
    const service = new AdContextService(
      repository({ findById: vi.fn(async () => null) }),
    );

    await expect(service.buildContext()).rejects.toThrow(/not found/);
  });

  it("resolve a cidade-pai quando a leitura prova o ancestral cidade", async () => {
    locationContextStore.setActiveLocation(neighborhood);
    const service = new AdContextService(repository());

    await expect(service.buildContext()).resolves.toEqual({
      active_location_id: "bairro-1",
      active_location_type: "neighborhood",
      parent_city_id: "cidade-1",
      fallback_location_id: null,
    });
  });

  it("ancestrais provados sem cidade geram parent_city_id null (ausência provada)", async () => {
    locationContextStore.setActiveLocation(neighborhood);
    const service = new AdContextService(
      repository({
        findAncestors: vi.fn(async () => [
          location("estado-1", LocationType.STATE, "pais-1"),
        ]),
      }),
    );

    const context = await service.buildContext();
    expect(context.parent_city_id).toBeNull();
    expect(context.active_location_type).toBe("neighborhood");
  });

  it("cidade ativa não lê ancestrais e não inventa cidade-pai", async () => {
    locationContextStore.setActiveLocation(city);
    const repo = repository();
    const service = new AdContextService(repo);

    const context = await service.buildContext("perfil-1");
    expect(context).toEqual({
      active_location_id: "cidade-1",
      active_location_type: "city",
      parent_city_id: null,
      fallback_location_id: "perfil-1",
    });
    expect(repo.findAncestors).not.toHaveBeenCalled();
  });
});
