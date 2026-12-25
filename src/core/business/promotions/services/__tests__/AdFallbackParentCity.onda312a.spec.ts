import { afterEach, describe, expect, it, vi } from "vitest";
import { locationContextStore } from "@/core/location/stores/LocationContextStore";
import type { ILocationRepository } from "@/core/location/repositories/ILocationRepository";
import { LocationStatus, LocationType, type Location } from "@/core/location/types";
import type { IAdRepository } from "../../repositories/IAdRepository";
import type { AdCampaignWithTargets } from "../../types";
import { AdContextService } from "../AdContextService";
import { AdEligibilityService } from "../AdEligibilityService";

// O repositório real (Supabase) nunca é usado: cada teste injeta o seu fake.
vi.mock("@/core/location/repositories/createLocationRepository", () => ({
  createLocationRepository: () => ({}),
}));

function location(id: string, type: LocationType, parent_id: string | null): Location {
  return {
    id,
    parent_id,
    type,
    slug: id,
    name: id,
    full_name: id,
    // Path coerente com o tipo (SSOT territorial onda 313B): cidade é
    // /br/<uf>/<slug>; bairro desce um nível abaixo da cidade.
    geographic_path:
      type === LocationType.CITY ? `/br/ba/${id}` : `/br/ba/salvador/${id}`,
    status: LocationStatus.ACTIVE,
    metadata: {},
    created_at: "2026-12-01T00:00:00.000Z",
    updated_at: "2026-12-01T00:00:00.000Z",
  };
}

const neighborhood = location("bairro-1", LocationType.NEIGHBORHOOD, "cidade-1");
const city = location("cidade-1", LocationType.CITY, "estado-1");

function locationRepository(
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

function campaign(
  id: string,
  targets: AdCampaignWithTargets["targets"],
): AdCampaignWithTargets {
  return {
    id,
    advertiser_name: "Padaria Central",
    title: `Campanha ${id}`,
    description: "Oferta local aprovada.",
    status: "active",
    review_status: "approved",
    billing_status: "paid",
    placement_key: "sidebar_widget",
    priority: 0,
    starts_at: "2026-07-09T00:00:00.000Z",
    ends_at: null,
    created_at: "2026-07-09T00:00:00.000Z",
    updated_at: "2026-07-09T00:00:00.000Z",
    targets,
  };
}

const cityCampaign = campaign("cidade", [
  { campaign_id: "cidade", location_id: "cidade-1", target_scope: "city" },
]);
const neighborhoodCampaign = campaign("bairro", [
  { campaign_id: "bairro", location_id: "bairro-1", target_scope: "neighborhood" },
]);

function adRepository(campaigns: AdCampaignWithTargets[]): IAdRepository {
  return {
    // Espelha o repositório real: só devolve campanha com target nos ids pedidos.
    findActiveCampaignsByLocationIds: vi.fn(async (_placement, locationIds) =>
      campaigns.filter((candidate) =>
        candidate.targets.some((target) => locationIds.includes(target.location_id)),
      ),
    ),
    findGenericCampaigns: vi.fn(async () => []),
    findById: vi.fn(async () => null),
  };
}

afterEach(() => {
  locationContextStore.clearActiveTerritory();
});

describe("fallback territorial alcança a cidade-pai (onda312a)", () => {
  it("contexto sem território ativo resolve a cidade-pai do fallback", async () => {
    const service = new AdContextService(locationRepository());

    const context = await service.buildContext("bairro-1");

    expect(context.active_location_id).toBeNull();
    expect(context.fallback_location_id).toBe("bairro-1");
    expect(context.fallback_parent_city_id).toBe("cidade-1");
  });

  it("erro ao ler ancestrais do fallback propaga (desconhecido ≠ sem cidade-pai)", async () => {
    const service = new AdContextService(
      locationRepository({
        findAncestors: vi.fn(async () => {
          throw new Error("falha de rede ao ler ancestrais");
        }),
      }),
    );

    await expect(service.buildContext("bairro-1")).rejects.toThrow(
      "falha de rede ao ler ancestrais",
    );
  });

  it("com território ativo o fallback não é resolvido nem consultado", async () => {
    locationContextStore.setActiveLocation(city);
    const findAncestors = vi.fn(async () => [city]);
    const service = new AdContextService(locationRepository({ findAncestors }));

    const context = await service.buildContext("bairro-1");

    expect(context.active_location_id).toBe("cidade-1");
    expect(context.fallback_parent_city_id ?? null).toBeNull();
    expect(findAncestors).not.toHaveBeenCalled();
  });

  it("campanha de cidade é entregue a quem só tem fallback de bairro", async () => {
    const service = new AdEligibilityService(adRepository([cityCampaign]));

    const result = await service.resolve("sidebar_widget", {
      active_location_id: null,
      active_location_type: null,
      parent_city_id: null,
      fallback_location_id: "bairro-1",
      fallback_parent_city_id: "cidade-1",
    });

    expect(result.campaign?.id).toBe("cidade");
    expect(result.resolution_source).toBe("fallback");
  });

  it("campanha exata do bairro do fallback vence a de cidade", async () => {
    const service = new AdEligibilityService(
      adRepository([cityCampaign, neighborhoodCampaign]),
    );

    const result = await service.resolve("sidebar_widget", {
      active_location_id: null,
      active_location_type: null,
      parent_city_id: null,
      fallback_location_id: "bairro-1",
      fallback_parent_city_id: "cidade-1",
    });

    expect(result.campaign?.id).toBe("bairro");
    expect(result.resolution_source).toBe("fallback");
  });

  it("sem cidade-pai conhecida, campanha de cidade não é inventada", async () => {
    const service = new AdEligibilityService(adRepository([cityCampaign]));

    const result = await service.resolve("sidebar_widget", {
      active_location_id: null,
      active_location_type: null,
      parent_city_id: null,
      fallback_location_id: "bairro-1",
      fallback_parent_city_id: null,
    });

    expect(result.campaign).toBeNull();
    expect(result.resolution_source).toBe("none");
  });
});
