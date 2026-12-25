import { describe, expect, it } from "vitest";
import * as fs from "node:fs";
import * as path from "node:path";
import { PRODUCT_MODULE_REGISTRY } from "../../../src/shared/config/productModuleRegistry";
import { PLATFORM_CAPABILITY_REGISTRY } from "../../../src/shared/config/platformCapabilityRegistry";
import {
  getActivePlatformCapabilities,
  getActiveProductModules,
} from "../../../src/shared/config/lifecycleRegistry";
import { isLaunchSurfaceEnabled } from "../../../src/app/config/launchScope";
import {
  LocationStatus,
  LocationType,
} from "../../../src/core/location/types";
import { resolveLaunchTerritoryAccess } from "../../../src/core/routing/config/launchTerritoryScope";
import type { ResolvedTerritory } from "../../../src/core/routing/types/territoryResolution";

function read(filePath: string): string {
  return fs.readFileSync(path.resolve(filePath), "utf-8");
}

describe("Territory Home launch-scope regression", () => {
  it("keeps Business active with horizontal Map/Nearby/Search capabilities", () => {
    // Portal e a verdade (decisao do dono 2026-12-13): gastronomia,
    // servicos e eventos ativos junto do business.
    expect(getActiveProductModules()).toEqual([
      "business",
      "gastronomy",
      "services",
      "events",
    ]);
    expect(getActivePlatformCapabilities()).toEqual(
      expect.arrayContaining(["map", "nearby", "search"]),
    );
    expect(PRODUCT_MODULE_REGISTRY.business.status).toBe("active");
    expect(PLATFORM_CAPABILITY_REGISTRY.nearby).toEqual({
      status: "active",
      dependsOnCapabilities: ["map", "location"],
    });

    expect(isLaunchSurfaceEnabled("business")).toBe(true);
    expect(isLaunchSurfaceEnabled("map")).toBe(true);
    expect(isLaunchSurfaceEnabled("nearby")).toBe(true);
    expect(isLaunchSurfaceEnabled("community")).toBe(false);
    expect(isLaunchSurfaceEnabled("classifieds")).toBe(false);
    expect(isLaunchSurfaceEnabled("search")).toBe(true);
  });

  it("keeps Home as infrastructure with only MVP destinations", () => {
    const source = read("src/app/pages/TerritoryHomePage.tsx");

    expect(source).toContain("MODULE_SLUGS.business");
    expect(source).toContain("MODULE_SLUGS.map");
    expect(source).toContain("MODULE_SLUGS.nearby");
    expect(source).toContain("MODULE_SLUGS.search");
    expect(source).not.toContain("isLaunchSurfaceEnabled");
    expect(source).not.toContain("MODULE_SLUGS.community");
    expect(source).not.toContain("MODULE_SLUGS.classifieds");
    expect(source).not.toContain("MODULE_SLUGS.services");
    expect(source).not.toContain("MODULE_SLUGS.gastronomy");
  });
});

describe("Launch territory geographic boundary", () => {
  const launchEnvironment = {
    VITE_LAUNCH_COUNTRY: "br",
    VITE_LAUNCH_STATE: "ba",
    VITE_LAUNCH_CITY: "salvador",
    VITE_LAUNCH_COMMUNITY_SLUG: "complexo-do-nordeste-de-amaralina",
  };

  function resolvedLocation(
    slug: string,
    type: LocationType,
    geographicPath: string,
  ): ResolvedTerritory {
    return {
      kind: "location",
      location: {
        id: slug,
        parent_id: "launch-city",
        type,
        slug,
        name: slug,
        full_name: slug,
        geographic_path: geographicPath,
        status: LocationStatus.ACTIVE,
        metadata: {},
        created_at: "2026-01-01T00:00:00.000Z",
        updated_at: "2026-01-01T00:00:00.000Z",
      },
    };
  }

  const memberSlugs = [
    "chapada-do-rio-vermelho",
    "nordeste-de-amaralina",
    "santa-cruz",
    "vale-das-pedrinhas",
  ];

  function resolvedGroup(cityPath: string): ResolvedTerritory {
    const anchorCityId = "launch-city";
    const members = memberSlugs.map((slug) => ({
      id: slug,
      parent_id: anchorCityId,
      type: LocationType.DISTRICT,
      slug,
      name: slug,
      full_name: slug,
      geographic_path: `${cityPath}/${slug}`,
      status: LocationStatus.ACTIVE,
      metadata: {},
      created_at: "2026-01-01T00:00:00.000Z",
      updated_at: "2026-01-01T00:00:00.000Z",
    }));

    return {
      kind: "group",
      group: {
        id: "launch-group",
        anchor_city_id: anchorCityId,
        slug: "complexo-do-nordeste-de-amaralina",
        name: "Complexo do Nordeste de Amaralina",
        description: null,
        status: "active",
        metadata: {},
        members,
        created_at: "2026-01-01T00:00:00.000Z",
        updated_at: "2026-01-01T00:00:00.000Z",
      },
    };
  }

  it("requires the canonical launch city path, not only a matching city slug", () => {
    expect(
      resolveLaunchTerritoryAccess(
        resolvedLocation("salvador", LocationType.CITY, "/br/ba/salvador"),
        launchEnvironment,
      ),
    ).toBe("city-entry");

    expect(
      resolveLaunchTerritoryAccess(
        resolvedLocation("salvador", LocationType.CITY, "/br/sp/salvador"),
        launchEnvironment,
      ),
    ).toBe("not-integrated");
  });

  it("requires official member slugs to be direct children of the launch city", () => {
    expect(
      resolveLaunchTerritoryAccess(
        resolvedLocation(
          "nordeste-de-amaralina",
          LocationType.DISTRICT,
          "/br/ba/salvador/nordeste-de-amaralina",
        ),
        launchEnvironment,
      ),
    ).toBe("portal");

    expect(
      resolveLaunchTerritoryAccess(
        resolvedLocation(
          "nordeste-de-amaralina",
          LocationType.DISTRICT,
          "/br/sp/sao-paulo/nordeste-de-amaralina",
        ),
        launchEnvironment,
      ),
    ).toBe("not-integrated");

    expect(
      resolveLaunchTerritoryAccess(
        resolvedLocation(
          "nordeste-de-amaralina",
          LocationType.DISTRICT,
          "/br/ba/salvador/sector/nordeste-de-amaralina",
        ),
        launchEnvironment,
      ),
    ).toBe("not-integrated");
  });

  it("requires the launch group and its full official membership to belong to the launch city", () => {
    expect(
      resolveLaunchTerritoryAccess(
        resolvedGroup("/br/ba/salvador"),
        launchEnvironment,
      ),
    ).toBe("portal");

    expect(
      resolveLaunchTerritoryAccess(
        resolvedGroup("/br/sp/sao-paulo"),
        launchEnvironment,
      ),
    ).toBe("not-integrated");
  });
});
