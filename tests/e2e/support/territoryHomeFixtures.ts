import type { Page, Route } from "@playwright/test";

const CREATED_AT = "2026-08-01T12:00:00.000Z";

export const HOME_TERRITORIES = {
  city: {
    id: "10000000-0000-4000-8000-000000000001",
    parent_id: null,
    type: "city",
    slug: "salvador",
    name: "Salvador",
    full_name: "Salvador, Bahia",
    geographic_path: "/br/ba/salvador",
    status: "active",
    metadata: {
      is_selector_active: true,
      is_landing_enabled: true,
      is_navigable: true,
      state_code: "BA",
    },
    created_at: CREATED_AT,
    updated_at: CREATED_AT,
  },
  nordeste: {
    id: "10000000-0000-4000-8000-000000000002",
    parent_id: "10000000-0000-4000-8000-000000000001",
    type: "district",
    slug: "nordeste-de-amaralina",
    name: "Nordeste de Amaralina",
    full_name: "Nordeste de Amaralina, Salvador, Bahia",
    geographic_path: "/br/ba/salvador/nordeste-de-amaralina",
    status: "active",
    metadata: {
      is_selector_active: true,
      is_landing_enabled: true,
      is_navigable: true,
      state_code: "BA",
      source_url:
        "https://services6.arcgis.com/GP5qdNaePRPh2SdT/arcgis/rest/services/bairros_app_dados_2010_e_2022/FeatureServer/0",
      source_object_id: 112,
    },
    created_at: CREATED_AT,
    updated_at: CREATED_AT,
  },
  valeria: {
    id: "10000000-0000-4000-8000-000000000003",
    parent_id: "10000000-0000-4000-8000-000000000001",
    type: "district",
    slug: "valeria",
    name: "Valéria",
    full_name: "Valéria, Salvador, Bahia",
    geographic_path: "/br/ba/salvador/valeria",
    status: "active",
    metadata: {
      is_selector_active: true,
      is_landing_enabled: true,
      is_navigable: true,
      state_code: "BA",
    },
    created_at: CREATED_AT,
    updated_at: CREATED_AT,
  },
} as const;

export const HOME_BUSINESS = {
  id: "20000000-0000-4000-8000-000000000001",
  profile_id: "30000000-0000-4000-8000-000000000001",
  business_name: "Mercado Horizonte",
  slug: "mercado-horizonte",
  category: "comercio",
  description: "Mercado local no Nordeste de Amaralina",
  location_id: HOME_TERRITORIES.nordeste.id,
  address_id: null,
  status: "active",
  is_premium: false,
  is_verified: true,
  rating: 4.8,
  recommendations_count: 12,
  business_role: "standalone",
  metadata: {
    neighborhood: "Nordeste de Amaralina",
    city: "Salvador",
    state: "BA",
  },
  latitude: -13.00525,
  longitude: -38.4737,
  geographic_path: HOME_TERRITORIES.nordeste.geographic_path,
  created_at: CREATED_AT,
  updated_at: CREATED_AT,
  address: null,
  location: {
    id: HOME_TERRITORIES.nordeste.id,
    name: "Nordeste de Amaralina",
    full_name: "Nordeste de Amaralina, Salvador, Bahia",
    geographic_path: HOME_TERRITORIES.nordeste.geographic_path,
    canonical_lat: -13.00525,
    canonical_lng: -38.4737,
  },
} as const;

type TerritoryRow = (typeof HOME_TERRITORIES)[keyof typeof HOME_TERRITORIES];

const ALL_TERRITORIES: readonly TerritoryRow[] =
  Object.values(HOME_TERRITORIES);

function valueWithoutOperator(value: string | null): string | null {
  if (!value) return null;
  const separatorIndex = value.indexOf(".");
  return separatorIndex >= 0 ? value.slice(separatorIndex + 1) : value;
}

function valuesFromInFilter(value: string | null): string[] {
  const raw = valueWithoutOperator(value);
  if (!raw) return [];
  return raw.replace(/^\(/, "").replace(/\)$/, "").split(",").filter(Boolean);
}

function locationRowsForRequest(url: URL): TerritoryRow[] {
  const geographicPath = valueWithoutOperator(
    url.searchParams.get("geographic_path"),
  );
  if (geographicPath) {
    if (geographicPath.endsWith("%")) {
      const prefix = geographicPath.slice(0, -1);
      return ALL_TERRITORIES.filter((row) =>
        row.geographic_path.startsWith(prefix),
      );
    }
    return ALL_TERRITORIES.filter(
      (row) => row.geographic_path === geographicPath,
    );
  }

  const id = valueWithoutOperator(url.searchParams.get("id"));
  if (id && !id.startsWith("(")) {
    return ALL_TERRITORIES.filter((row) => row.id === id);
  }

  const ids = valuesFromInFilter(url.searchParams.get("id"));
  if (ids.length > 0) {
    return ALL_TERRITORIES.filter((row) => ids.includes(row.id));
  }

  const slug = valueWithoutOperator(url.searchParams.get("slug"));
  const parentId = valueWithoutOperator(url.searchParams.get("parent_id"));
  if (slug && parentId) {
    return ALL_TERRITORIES.filter(
      (row) => row.slug === slug && row.parent_id === parentId,
    );
  }

  const parentIds = valuesFromInFilter(url.searchParams.get("parent_id"));
  if (parentIds.length > 0) {
    return ALL_TERRITORIES.filter(
      (row) => row.parent_id !== null && parentIds.includes(row.parent_id),
    );
  }

  if (parentId) {
    return ALL_TERRITORIES.filter((row) => row.parent_id === parentId);
  }

  const orFilter = url.searchParams.get("or") ?? "";
  if (orFilter.includes(HOME_TERRITORIES.nordeste.geographic_path)) {
    return [HOME_TERRITORIES.nordeste];
  }
  if (orFilter.includes(HOME_TERRITORIES.valeria.geographic_path)) {
    return [HOME_TERRITORIES.valeria];
  }
  if (orFilter.includes(HOME_TERRITORIES.city.geographic_path)) {
    return [...ALL_TERRITORIES];
  }

  return [...ALL_TERRITORIES];
}

function requestTargetsNordeste(url: URL): boolean {
  return decodeURIComponent(url.search).includes(HOME_TERRITORIES.nordeste.id);
}

function requestTargetsFixtureBusiness(url: URL): boolean {
  const query = decodeURIComponent(url.search);
  return (
    !query ||
    query.includes(HOME_TERRITORIES.nordeste.id) ||
    query.includes(HOME_BUSINESS.profile_id) ||
    query.includes(HOME_BUSINESS.id)
  );
}

function fixtureRows(table: string, url: URL): unknown[] {
  if (table === "locations") return locationRowsForRequest(url);

  if (table === "public_business_search") {
    return requestTargetsFixtureBusiness(url) ? [HOME_BUSINESS] : [];
  }

  if (table === "business_data") {
    const select = url.searchParams.get("select") ?? "";
    if (!requestTargetsNordeste(url) || !select.includes("owner_profile"))
      return [];
    return [
      {
        id: "20000000-0000-4000-8000-000000000001",
        profile_id: "30000000-0000-4000-8000-000000000001",
        business_name: "Oficina Horizonte",
        category: "Serviços automotivos",
        metadata: {},
        rating: 4.8,
        is_premium: false,
        is_verified: true,
        slug: "oficina-horizonte",
        location_id: HOME_TERRITORIES.nordeste.id,
        status: "active",
        created_at: CREATED_AT,
        location: { geographic_path: HOME_TERRITORIES.nordeste.geographic_path },
        owner_profile: {
          display_name: "Oficina Horizonte",
          name: "Oficina Horizonte",
          username: "oficina_horizonte",
        },
      },
    ];
  }

  return [];
}

async function fulfillPostgrest(route: Route, rows: unknown[]): Promise<void> {
  const request = route.request();
  const acceptsSingle = (request.headers().accept ?? "").includes(
    "application/vnd.pgrst.object+json",
  );
  const body = acceptsSingle ? (rows[0] ?? null) : rows;
  const rangeEnd = Math.max(0, rows.length - 1);

  await route.fulfill({
    status: 200,
    contentType: "application/json; charset=utf-8",
    headers: {
      "access-control-allow-origin": "*",
      "access-control-expose-headers": "Content-Range",
      "content-range": rows.length > 0 ? `0-${rangeEnd}/${rows.length}` : "*/0",
    },
    body: request.method() === "HEAD" ? undefined : JSON.stringify(body),
  });
}

/**
 * Backend read fixture for public Home tests.
 *
 * It intercepts only browser requests made by the test. Application code keeps
 * using the real repositories and policies; Production never receives fixture
 * data and the suite performs no database mutation.
 */
export async function installTerritoryHomeFixtures(page: Page): Promise<void> {
  await page.route(/\/auth\/v1\/.*/, async (route) => {
    await route.fulfill({
      status: 200,
      contentType: "application/json; charset=utf-8",
      body: JSON.stringify({ user: null }),
    });
  });

  await page.route(/\/(?:storage|functions)\/v1\/.*/, async (route) => {
    await route.fulfill({
      status: 200,
      contentType: "application/json; charset=utf-8",
      body: JSON.stringify([]),
    });
  });

  await page.route("https://nominatim.openstreetmap.org/**", async (route) => {
    const url = new URL(route.request().url());
    const body = url.pathname.endsWith("/reverse")
      ? {
          address: {
            neighbourhood: "Nordeste de Amaralina",
            city: "Salvador",
            state: "Bahia",
            state_code: "BA",
            country_code: "br",
          },
        }
      : [];
    await route.fulfill({
      status: 200,
      contentType: "application/json; charset=utf-8",
      body: JSON.stringify(body),
    });
  });

  await page.route("https://services6.arcgis.com/**", async (route) => {
    await route.fulfill({
      status: 200,
      contentType: "application/geo+json; charset=utf-8",
      body: JSON.stringify({
        type: "FeatureCollection",
        features: [
          {
            type: "Feature",
            properties: { name: "Nordeste de Amaralina" },
            geometry: {
              type: "Polygon",
              coordinates: [
                [
                  [-38.49, -13.02],
                  [-38.46, -13.02],
                  [-38.46, -12.99],
                  [-38.49, -12.99],
                  [-38.49, -13.02],
                ],
              ],
            },
          },
        ],
      }),
    });
  });

  await page.route(/\/rest\/v1\/([^?]+)/, async (route) => {
    const url = new URL(route.request().url());
    const table = url.pathname.split("/rest/v1/")[1]?.split("/")[0] ?? "";
    await fulfillPostgrest(route, fixtureRows(table, url));
  });

  await page.route(/\/rest\/v1\/rpc\/.*/, async (route) => {
    const url = new URL(route.request().url());
    const rpcName = url.pathname.split("/rpc/")[1] ?? "";

    if (
      rpcName === "search_entities_by_radius" ||
      rpcName === "search_entities_hybrid"
    ) {
      await fulfillPostgrest(route, [
        {
          id: HOME_BUSINESS.profile_id,
          name: HOME_BUSINESS.business_name,
          latitude: HOME_BUSINESS.latitude,
          longitude: HOME_BUSINESS.longitude,
          distance_meters: 430,
          location_id: HOME_BUSINESS.location_id,
          in_territory: true,
          slug: HOME_BUSINESS.slug,
        },
      ]);
      return;
    }

    await fulfillPostgrest(route, []);
  });
}
