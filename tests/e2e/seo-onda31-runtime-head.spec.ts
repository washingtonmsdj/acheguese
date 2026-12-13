import { test, expect } from "@playwright/test";
import type { Page, Route } from "@playwright/test";
import { expectOwnHead } from "./seo-runtime-head-helper";

// Onda 31 (confirmacao 31b): prova de RUNTIME (preview servido +
// Chromium real) do JSON-LD territorial no ramo que faltava —
// kind === 'location' COM modulo: paginas de modulo em BAIRRO
// (/ba/salvador/nordeste-de-amaralina/empresas, /mapa e /busca).
// A onda 29 provou o grupo (hub, empresas, mapa, busca) e a landing
// do bairro; a pagina de modulo em bairro nunca tinha sido
// visitada por nenhuma spec de runtime — a mesma classe de risco
// que quebrou o head nas ondas 24-27 (Helmet concorrente montando
// por ultimo) morava aqui sem prova.
//
// O ramo e distinto do grupo em tres pontos, todos travados:
//   - Place COM geo: latitude/longitude do metadata da propria
//     location (no grupo o Place nao emite geo);
//   - a cidade do endereco/breadcrumb sai do metadata.city_name da
//     propria location (no grupo vem do 1o membro);
//   - BreadcrumbList com o nome do bairro no item 2 e o rotulo do
//     modulo (SSOT MODULE_COPY) no item 3; WebSite ausente (WebSite
//     e so da landing, sem modulo).
//
// Valores MEDIDOS na sonda da onda 31b (seo-onda31-probe.log,
// build de producao -> preview -> Chromium, fixtures PostgREST
// declaradas identicas as da onda 29): titulo
// "Achegue-se Nordeste de Amaralina | <Modulo> em Salvador",
// canonical proprio, Place/BreadcrumbList identicos nas leituras
// imediata e assentada (+3s) — nenhum Helmet concorrente venceu o
// TerritorialSEO nestas superficies.

const ORIGIN = "https://acheguese.com.br";
const FIXTURE_TS = "2026-01-01T00:00:00.000Z";
const CITY_ID = "fixture-city-salvador";
const GROUP_ID = "fixture-group-complexo";
const DISTRICT_PATH = "/ba/salvador/nordeste-de-amaralina";
const DISTRICT_NAME = "Nordeste de Amaralina";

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

const MEMBER_ROWS: LocationRow[] = (
  [
    ["nordeste-de-amaralina", "Nordeste de Amaralina", { latitude: -13.00912935, longitude: -38.47367582 }],
    ["santa-cruz", "Santa Cruz", {}],
    ["vale-das-pedrinhas", "Vale das Pedrinhas", {}],
    ["chapada-do-rio-vermelho", "Chapada do Rio Vermelho", {}],
  ] as const
).map(([slug, name, extra]) =>
  locationRow({
    id: `fixture-loc-${slug}`,
    parent_id: CITY_ID,
    type: "district",
    slug,
    name,
    full_name: `${name}, Salvador - BA`,
    geographic_path: `/br/ba/salvador/${slug}`,
    metadata: { city_name: "Salvador", state_code: "BA", ...extra },
  }),
);

const GROUP_ROW = {
  id: GROUP_ID,
  slug: "complexo-do-nordeste-de-amaralina",
  name: "Complexo do Nordeste de Amaralina",
  description: "Fixture declarada da prova de runtime da onda 29.",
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

// Resolve cidade/bairro/grupo das rotas territoriais com as fixtures
// (mesmo padrao declarado das ondas 26-29).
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

// Disponibilidade do modulo pro bairro (mapa): mesmo desenho
// declarado da onda 29 — o mock generaliza por id de location e
// cobre o eq. do bairro.
async function mockGroupRollouts(page: Page) {
  await page.route("**/rest/v1/module_rollouts*", async (route) => {
    const request = route.request();
    if (request.method() === "HEAD") {
      await fulfillHead(route);
      return;
    }
    const url = new URL(request.url());
    const moduleKey = eqFilter(url, "module_key") ?? "business";
    const locationParam = url.searchParams.get("location_id") ?? "";
    const wantedIds = locationParam.startsWith("in.(")
      ? locationParam.slice(4, -1).split(",")
      : locationParam.startsWith("eq.")
        ? [locationParam.slice(3)]
        : MEMBER_ROWS.map((member) => member.id as string);
    const rows = MEMBER_ROWS.filter((member) =>
      wantedIds.includes(member.id as string),
    ).map((member) => ({
      id: `fixture-rollout-${moduleKey}-${member.id as string}`,
      module_key: moduleKey,
      location_id: member.id,
      status: "active",
      config: null,
      created_at: FIXTURE_TS,
      updated_at: FIXTURE_TS,
    }));
    await fulfillJson(route, rows);
  });
}

type JsonLdObject = Record<string, unknown> & { "@type"?: string };

// Le e PARSEIA todos os scripts ld+json do DOM renderizado. Script
// que nao parseia derruba a prova: JSON-LD invalido e invisivel pro
// crawler, igual a ausente.
async function readJsonLd(page: Page): Promise<JsonLdObject[]> {
  const raw = await page.evaluate(() =>
    Array.from(
      document.querySelectorAll('script[type="application/ld+json"]'),
    ).map((script) => script.textContent ?? ""),
  );
  return raw.map((text, index) => {
    try {
      return JSON.parse(text) as JsonLdObject;
    } catch {
      throw new Error(`script ld+json #${index} nao parseia: ${text.slice(0, 120)}`);
    }
  });
}

function byType(scripts: JsonLdObject[], type: string): JsonLdObject[] {
  return scripts.filter((script) => script["@type"] === type);
}

// Espera o JSON-LD ESTABILIZADO: o conjunto de tipos esperado presente
// (o TerritorialSEO so monta depois que o territorio resolve; ler
// cedo demais provaria o loading, nao a pagina).
async function expectJsonLdTypes(
  page: Page,
  path: string,
  expectedTypes: string[],
): Promise<JsonLdObject[]> {
  let scripts: JsonLdObject[] = [];
  await expect
    .poll(
      async () => {
        scripts = await readJsonLd(page);
        const types = scripts.map((script) => script["@type"]);
        return expectedTypes.every((type) => types.includes(type))
          ? types.join(",")
          : "";
      },
      { timeout: 90_000 },
    )
    .not.toBe("");
  console.log(
    `[onda31] ${path} ->`,
    JSON.stringify(scripts.map((script) => script["@type"])),
  );
  return scripts;
}

function expectDistrictPlace(scripts: JsonLdObject[], url: string) {
  const places = byType(scripts, "Place");
  expect(places, "exatamente um Place").toHaveLength(1);
  const place = places[0];
  expect(place["@context"]).toBe("https://schema.org");
  expect(place.name).toBe(DISTRICT_NAME);
  expect(place.description).toBe(
    `Informações, serviços e comunidade de ${DISTRICT_NAME}`,
  );
  expect(place.address).toEqual({
    "@type": "PostalAddress",
    addressLocality: "Salvador",
    addressRegion: "BA",
    addressCountry: "BR",
  });
  // O ramo location COM modulo mantem o geo do metadata da location
  // (na landing de bairro ele ja saia na onda 29; com modulo, nada
  // no caminho troca o resolved — provado na sonda da 31b).
  expect(place.geo).toEqual({
    "@type": "GeoCoordinates",
    latitude: -13.00912935,
    longitude: -38.47367582,
  });
  expect(place.url).toBe(url);
}

function expectDistrictBreadcrumb(
  scripts: JsonLdObject[],
  moduleLabel: string,
  moduleUrl: string,
) {
  const breadcrumbs = byType(scripts, "BreadcrumbList");
  expect(breadcrumbs, "exatamente um BreadcrumbList").toHaveLength(1);
  expect(breadcrumbs[0]["@context"]).toBe("https://schema.org");
  expect(breadcrumbs[0].itemListElement).toEqual([
    {
      "@type": "ListItem",
      position: 1,
      name: "Salvador",
      item: `${ORIGIN}/ba/salvador`,
    },
    {
      "@type": "ListItem",
      position: 2,
      name: DISTRICT_NAME,
      item: `${ORIGIN}${DISTRICT_PATH}`,
    },
    {
      "@type": "ListItem",
      position: 3,
      name: moduleLabel,
      item: moduleUrl,
    },
  ]);
}

function expectNoWebSite(scripts: JsonLdObject[]) {
  expect(byType(scripts, "WebSite"), "WebSite e so da landing").toHaveLength(0);
}

test.describe("SEO onda 31 — JSON-LD de modulo em bairro em runtime (preview)", () => {
  test.setTimeout(300_000);

  test("empresas em bairro emite Place com geo e BreadcrumbList com o modulo, sem WebSite", async ({
    page,
  }) => {
    await mockTerritoryResolution(page);
    const path = `${DISTRICT_PATH}/empresas`;
    await expectOwnHead(
      page,
      path,
      `Achegue-se ${DISTRICT_NAME} | Empresas em Salvador`,
      path,
      { logPrefix: "onda31" },
    );
    const scripts = await expectJsonLdTypes(page, path, [
      "Place",
      "BreadcrumbList",
    ]);
    expect(scripts).toHaveLength(2);
    expectDistrictPlace(scripts, `${ORIGIN}${path}`);
    expectDistrictBreadcrumb(scripts, "Empresas", `${ORIGIN}${path}`);
    expectNoWebSite(scripts);
  });

  test("mapa em bairro emite Place com geo e BreadcrumbList com o modulo, sem WebSite", async ({
    page,
  }) => {
    await mockTerritoryResolution(page);
    await mockGroupRollouts(page);
    const path = `${DISTRICT_PATH}/mapa`;
    await expectOwnHead(
      page,
      path,
      `Achegue-se ${DISTRICT_NAME} | Mapa em Salvador`,
      path,
      { logPrefix: "onda31" },
    );
    const scripts = await expectJsonLdTypes(page, path, [
      "Place",
      "BreadcrumbList",
    ]);
    expect(scripts).toHaveLength(2);
    expectDistrictPlace(scripts, `${ORIGIN}${path}`);
    expectDistrictBreadcrumb(scripts, "Mapa", `${ORIGIN}${path}`);
    expectNoWebSite(scripts);
  });

  test("busca em bairro emite Place com geo e BreadcrumbList com o modulo, sem WebSite", async ({
    page,
  }) => {
    await mockTerritoryResolution(page);
    const path = `${DISTRICT_PATH}/busca`;
    await expectOwnHead(
      page,
      path,
      `Achegue-se ${DISTRICT_NAME} | Busca em Salvador`,
      path,
      { logPrefix: "onda31" },
    );
    const scripts = await expectJsonLdTypes(page, path, [
      "Place",
      "BreadcrumbList",
    ]);
    expect(scripts).toHaveLength(2);
    expectDistrictPlace(scripts, `${ORIGIN}${path}`);
    expectDistrictBreadcrumb(scripts, "Busca", `${ORIGIN}${path}`);
    expectNoWebSite(scripts);
  });
});
