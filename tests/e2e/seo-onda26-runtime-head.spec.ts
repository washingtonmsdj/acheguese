import { test } from "@playwright/test";
import type { Page, Route } from "@playwright/test";
import { expectOwnHead } from "./seo-runtime-head-helper";

// Onda 26: prova de RUNTIME (preview servido + Chromium real) das
// superficies territoriais publicas — a ultima familia de head que so
// tinha trava estatica. O head dessas superficies nasce do
// TerritorialSEO (buildTerritorialMetadata, o SSOT) depois que o
// useResolveTerritoryFromUrl resolve o territorio da URL, entao a
// prova precisa resolver territorio de verdade no navegador.
//
// Sem backend de E2E nesta VM, a resolucao e respondida por fixtures
// DECLARADAS do PostgREST (mesmo padrao da onda 24 pro /ba): o hook, o
// layout, o TerritorialSEO e a emissao do head sao 100% codigo real do
// produto; so o dado territorial e o da fixture, espelhando o recorte
// de lancamento (Salvador + Complexo do Nordeste de Amaralina e seus 4
// bairros oficiais). O formato de resposta e o do PostgREST real:
// array JSON (1 linha = registro do maybeSingle; 0 = null).
//
// Superficies e heads esperados (do SSOT buildTerritorialMetadata):
//   /ba/salvador
//     -> hub da cidade (TerritoryCityEntry): "Salvador | Achegue-se"
//        + canonical /ba/salvador (TerritorialFallbackSEO pela policy)
//   /ba/salvador/complexo-do-nordeste-de-amaralina
//     -> hub do grupo: "Complexo do Nordeste de Amaralina | Achegue-se"
//   /ba/salvador/nordeste-de-amaralina
//     -> hub de bairro membro: "Nordeste de Amaralina | Achegue-se"
//   /ba/salvador/complexo-do-nordeste-de-amaralina/empresas
//     -> modulo Empresas no grupo:
//        "Achegue-se Complexo do Nordeste de Amaralina | Empresas em Salvador"
//   /ba/salvador/complexo-do-nordeste-de-amaralina/empresas/padaria-fixture
//     -> detalhe de empresa (BusinessSEO): "Padaria Fixture | Achegue-se"

const FIXTURE_TS = "2026-01-01T00:00:00.000Z";
const CITY_ID = "fixture-city-salvador";
const GROUP_ID = "fixture-group-complexo";
const GROUP_PATH = "/ba/salvador/complexo-do-nordeste-de-amaralina";
const BUSINESS_SLUG = "padaria-fixture";
const BUSINESS_PATH = `${GROUP_PATH}/empresas/${BUSINESS_SLUG}`;

type LocationRow = Record<string, unknown>;

function locationRow(partial: LocationRow): LocationRow {
  return {
    parent_id: null,
    status: "active",
    metadata: {},
    created_at: FIXTURE_TS,
    updated_at: FIXTURE_TS,
    ...partial,
  };
}

const CITY_ROW = locationRow({
  id: CITY_ID,
  parent_id: "fixture-state-ba",
  type: "city",
  slug: "salvador",
  name: "Salvador",
  full_name: "Salvador, BA",
  geographic_path: "/br/ba/salvador",
});

const MEMBER_ROWS: LocationRow[] = [
  ["nordeste-de-amaralina", "Nordeste de Amaralina"],
  ["santa-cruz", "Santa Cruz"],
  ["vale-das-pedrinhas", "Vale das Pedrinhas"],
  ["chapada-do-rio-vermelho", "Chapada do Rio Vermelho"],
].map(([slug, name]) =>
  locationRow({
    id: `fixture-loc-${slug}`,
    parent_id: CITY_ID,
    type: "district",
    slug,
    name,
    full_name: `${name}, Salvador - BA`,
    geographic_path: `/br/ba/salvador/${slug}`,
  }),
);

const GROUP_ROW = {
  id: GROUP_ID,
  slug: "complexo-do-nordeste-de-amaralina",
  name: "Complexo do Nordeste de Amaralina",
  description: "Fixture declarada da prova de runtime da onda 26.",
  anchor_city_id: CITY_ID,
  status: "active",
  metadata: {},
  created_at: FIXTURE_TS,
  updated_at: FIXTURE_TS,
};

async function fulfillJson(route: Route, body: unknown) {
  await route.fulfill({
    status: 200,
    contentType: "application/json",
    body: JSON.stringify(body),
  });
}

async function fulfillHead(route: Route) {
  await route.fulfill({
    status: 200,
    headers: { "content-range": "*/0" },
    body: "",
  });
}

function eqFilter(url: URL, key: string): string | null {
  const raw = url.searchParams.get(key);
  return raw && raw.startsWith("eq.") ? raw.slice(3) : null;
}

// Resolve cidade/bairro/grupo das rotas territoriais com as fixtures.
async function mockTerritoryResolution(page: Page) {
  await page.route("**/rest/v1/locations*", async (route) => {
    const request = route.request();
    if (request.method() === "HEAD") {
      await fulfillHead(route);
      return;
    }
    const wanted = eqFilter(new URL(request.url()), "geographic_path");
    const row = [CITY_ROW, ...MEMBER_ROWS].find(
      (candidate) => candidate.geographic_path === wanted,
    );
    await fulfillJson(route, row ? [row] : []);
  });

  await page.route("**/rest/v1/territorial_groups*", async (route) => {
    const request = route.request();
    if (request.method() === "HEAD") {
      await fulfillHead(route);
      return;
    }
    const url = new URL(request.url());
    const slug = eqFilter(url, "slug");
    const id = eqFilter(url, "id");
    const filtered = slug !== null || id !== null;
    const matches =
      (slug === GROUP_ROW.slug && eqFilter(url, "anchor_city_id") === CITY_ID) ||
      id === GROUP_ID;
    await fulfillJson(route, !filtered || matches ? [GROUP_ROW] : []);
  });

  await page.route("**/rest/v1/territorial_group_members*", async (route) => {
    const request = route.request();
    if (request.method() === "HEAD") {
      await fulfillHead(route);
      return;
    }
    const url = new URL(request.url());
    const groupFilter =
      eqFilter(url, "group_id") ??
      (url.searchParams.get("group_id")?.includes(GROUP_ID) ? GROUP_ID : null);
    await fulfillJson(
      route,
      groupFilter === GROUP_ID
        ? MEMBER_ROWS.map((member) => ({ locations: member }))
        : [],
    );
  });
}

// Detalhe de empresa: a rota canonica resolve o slug na view
// public_business_search e a pagina le o snapshot da RPC
// get_public_business_snapshot_by_slug. As duas respostas sao fixtures
// declaradas; BusinessSEO, a pagina e a emissao do head sao reais.
const BUSINESS_SNAPSHOT = {
  identity: {
    profileId: "fixture-profile-padaria",
    businessId: null,
    slug: BUSINESS_SLUG,
    displayName: "Padaria Fixture",
    canonicalBusinessUrl: BUSINESS_PATH,
  },
  institutional: {
    name: "Padaria Fixture",
    description: "Empresa ficticia declarada para a prova de head da onda 26.",
    category: "Padaria",
    photos: [],
    addressText: "Rua Fixture, 100",
    locationText: "Nordeste de Amaralina, Salvador - BA",
    openStatus: { open: null, todayHours: null },
    rating: 0,
    reviewCount: 0,
    business: {
      id: "fixture-business-padaria",
      profile_id: "fixture-profile-padaria",
      name: "Padaria Fixture",
      slug: BUSINESS_SLUG,
      category: "Padaria",
      description: "Empresa ficticia declarada para a prova de head da onda 26.",
      logo_url: null,
      banner_url: null,
      formas_pagamento: [],
      modos_atendimento: ["presencial"],
      tem_delivery: false,
      is_premium: false,
      status: "active",
      metadata: {},
      address: {
        street: "Rua Fixture",
        number: "100",
        neighborhood: "Nordeste de Amaralina",
        city: "Salvador",
        state: "BA",
        latitude: -13.00912935,
        longitude: -38.47367582,
      },
      business_address: "Rua Fixture, 100",
      location: {
        name: "Nordeste de Amaralina",
        full_name: "Nordeste de Amaralina, Salvador - BA",
      },
      geographic_path: "/br/ba/salvador/complexo-do-nordeste-de-amaralina",
    },
  },
  verticals: {
    activeVerticals: [],
    primaryVertical: null,
    canonicalVerticalUrl: null,
    verticalPublicUrls: {},
  },
  gastronomyPreview: [],
  seo: {
    title: "Padaria Fixture | Achegue-se",
    description: "Empresa ficticia declarada para a prova de head da onda 26.",
    canonical: BUSINESS_PATH,
    robots:
      "index, follow, max-image-preview:large, max-snippet:-1, max-video-preview:-1",
    schemaType: "LocalBusiness",
    hasLocalBusinessSchema: true,
    hasRestaurantSchema: false,
  },
};

async function mockBusinessDetail(page: Page) {
  await page.route("**/rest/v1/public_business_search*", async (route) => {
    const request = route.request();
    if (request.method() === "HEAD") {
      await fulfillHead(route);
      return;
    }
    const slug = eqFilter(new URL(request.url()), "slug");
    await fulfillJson(
      route,
      slug === BUSINESS_SLUG
        ? [
            {
              profile_id: "fixture-profile-padaria",
              slug: BUSINESS_SLUG,
              is_premium: false,
              location: {
                geographic_path:
                  "/br/ba/salvador/complexo-do-nordeste-de-amaralina",
              },
            },
          ]
        : [],
    );
  });

  await page.route(
    "**/rest/v1/rpc/get_public_business_snapshot_by_slug*",
    async (route) => {
      await fulfillJson(route, BUSINESS_SNAPSHOT);
    },
  );
}

test.describe("SEO onda 26 — head territorial em runtime (preview)", () => {
  test.setTimeout(300_000);

  test("hub da cidade /ba/salvador emite titulo Salvador e canonical proprio", async ({
    page,
  }) => {
    await mockTerritoryResolution(page);
    await expectOwnHead(page, "/ba/salvador", "Salvador | Achegue-se", "/ba/salvador", {
      logPrefix: "onda26",
    });
  });

  test("hub do grupo emite titulo do Complexo e canonical proprio", async ({ page }) => {
    await mockTerritoryResolution(page);
    await expectOwnHead(
      page,
      GROUP_PATH,
      "Complexo do Nordeste de Amaralina | Achegue-se",
      GROUP_PATH,
      { logPrefix: "onda26" },
    );
  });

  test("hub de bairro membro emite titulo do bairro e canonical proprio", async ({
    page,
  }) => {
    await mockTerritoryResolution(page);
    await expectOwnHead(
      page,
      "/ba/salvador/nordeste-de-amaralina",
      "Nordeste de Amaralina | Achegue-se",
      "/ba/salvador/nordeste-de-amaralina",
      { logPrefix: "onda26" },
    );
  });

  test("modulo empresas no grupo emite titulo do modulo e canonical proprio", async ({
    page,
  }) => {
    await mockTerritoryResolution(page);
    await expectOwnHead(
      page,
      `${GROUP_PATH}/empresas`,
      "Achegue-se Complexo do Nordeste de Amaralina | Empresas em Salvador",
      `${GROUP_PATH}/empresas`,
      { logPrefix: "onda26" },
    );
  });

  test("detalhe de empresa emite titulo da empresa e canonical proprio", async ({
    page,
  }) => {
    await mockBusinessDetail(page);
    await expectOwnHead(page, BUSINESS_PATH, "Padaria Fixture | Achegue-se", BUSINESS_PATH, {
      logPrefix: "onda26",
    });
  });
});
