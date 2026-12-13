import { test, expect } from "@playwright/test";
import type { Page, Route } from "@playwright/test";
import { expectOwnHead, readHead } from "./seo-runtime-head-helper";

// Onda 29: prova de RUNTIME (preview servido + Chromium real) do
// JSON-LD territorial — Place, BreadcrumbList e WebSite com
// SearchAction — nas superficies ja cobertas pelas ondas 26/27/28.
// Ate aqui o JSON-LD so tinha trava ESTATICA (o fonte do
// TerritorialSEO); ninguem provava o que o DOM renderizado entrega
// pro crawler depois que o territorio resolve e os chunks lazy
// montam — a mesma classe de risco que quebrou o head nas ondas
// 24-27 (Helmet concorrente montando por ultimo).
//
// O emissor e o TerritorialSEO (dono unico do head territorial):
//   - Place: sempre, com nome/descricao do territorio resolvido,
//     endereco da cidade (metadata city_name/state_code da location
//     ou do 1o membro do grupo) e url = origem publica + canonical;
//     geo so em location com latitude/longitude finitas no metadata.
//   - BreadcrumbList: so em superficie indexavel (robots comeca com
//     "index") — modulo pausado (noindex) NAO anuncia trilha. Itens:
//     cidade -> territorio -> rotulo do modulo (SSOT MODULE_COPY),
//     sem o prefixo de estado ("/ba" e so roteamento, nao e pagina).
//   - WebSite + SearchAction: so na landing (sem modulo), com
//     urlTemplate "<origem>/busca?q={search_term_string}".
//
// As fixtures sao as das ondas 26/27 (PostgREST declarado) com UM
// enriquecimento declarado: o metadata das locations membro carrega
// city_name/state_code (e latitude/longitude no Nordeste de
// Amaralina) — e desse metadata que o TerritorialSEO le a cidade do
// endereco/breadcrumb e o geo do Place; sem ele a fixture provaria
// o fallback (nome do bairro como cidade), nao o contrato.
//
// Superficies provadas:
//   hub do grupo      -> Place + BreadcrumbList(2) + WebSite
//   hub de bairro     -> Place(com geo) + BreadcrumbList(2) + WebSite
//   empresas no grupo -> Place + BreadcrumbList(3, "Empresas"), sem WebSite
//   mapa no grupo     -> Place + BreadcrumbList(3, "Mapa"), sem WebSite
//   busca no grupo    -> Place + BreadcrumbList(3, "Busca"), sem WebSite
//   gastronomia (modulo pausado, rota cai no NotFound do app)
//                     -> sem BreadcrumbList e sem WebSite (portoes)
//   hub da cidade     -> NENHUM JSON-LD (TerritorialFallbackSEO nao
//                        emite structured data; controle negativo)
//
// Observacao registrada na sonda (sem assert, candidato de
// integracao): na rota pausada de gastronomia o DOM assentado mistura
// o head do NotFound (titulo/robots) com o <script> do Place do
// TerritorialSEO do layout — os portoes de BreadcrumbList/WebSite
// seguram, mas o Place de uma pagina 404 e inconsistente por
// desenho; a correcao e da frente dona do layout/roteamento.

const ORIGIN = "https://acheguese.com.br";
const FIXTURE_TS = "2026-01-01T00:00:00.000Z";
const CITY_ID = "fixture-city-salvador";
const GROUP_ID = "fixture-group-complexo";
const GROUP_PATH = "/ba/salvador/complexo-do-nordeste-de-amaralina";
const DISTRICT_PATH = "/ba/salvador/nordeste-de-amaralina";
const GROUP_NAME = "Complexo do Nordeste de Amaralina";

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
  name: GROUP_NAME,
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
// (mesmo padrao declarado das ondas 26/27/28).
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

// Disponibilidade do grupo pros modulos horizontais (mapa): mesmo
// desenho declarado da onda 27 — rollout ATIVO dos 4 membros.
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
    `[onda29] ${path} ->`,
    JSON.stringify(scripts.map((script) => script["@type"])),
  );
  return scripts;
}

function expectPlace(
  scripts: JsonLdObject[],
  expected: { name: string; description: string; url: string; geo?: unknown },
) {
  const places = byType(scripts, "Place");
  expect(places, "exatamente um Place").toHaveLength(1);
  const place = places[0];
  expect(place["@context"]).toBe("https://schema.org");
  expect(place.name).toBe(expected.name);
  expect(place.description).toBe(expected.description);
  expect(place.address).toEqual({
    "@type": "PostalAddress",
    addressLocality: "Salvador",
    addressRegion: "BA",
    addressCountry: "BR",
  });
  expect(place.url).toBe(expected.url);
  if (expected.geo) {
    expect(place.geo).toEqual(expected.geo);
  } else {
    expect(place.geo, "grupo nao emite geo").toBeUndefined();
  }
}

function expectBreadcrumb(
  scripts: JsonLdObject[],
  items: { name: string; item: string }[],
) {
  const breadcrumbs = byType(scripts, "BreadcrumbList");
  expect(breadcrumbs, "exatamente um BreadcrumbList").toHaveLength(1);
  expect(breadcrumbs[0]["@context"]).toBe("https://schema.org");
  expect(breadcrumbs[0].itemListElement).toEqual(
    items.map((item, index) => ({
      "@type": "ListItem",
      position: index + 1,
      name: item.name,
      item: item.item,
    })),
  );
}

function expectWebSite(scripts: JsonLdObject[]) {
  const websites = byType(scripts, "WebSite");
  expect(websites, "exatamente um WebSite").toHaveLength(1);
  const website = websites[0];
  expect(website["@context"]).toBe("https://schema.org");
  expect(website.name).toBe("Achegue-se");
  expect(website.url).toBe(ORIGIN);
  expect(website.potentialAction).toEqual({
    "@type": "SearchAction",
    target: {
      "@type": "EntryPoint",
      urlTemplate: `${ORIGIN}/busca?q={search_term_string}`,
    },
    "query-input": "required name=search_term_string",
  });
}

function expectNoWebSite(scripts: JsonLdObject[]) {
  expect(byType(scripts, "WebSite"), "WebSite e so da landing").toHaveLength(0);
}

const CITY_CRUMB = { name: "Salvador", item: `${ORIGIN}/ba/salvador` };
const GROUP_CRUMB = { name: GROUP_NAME, item: `${ORIGIN}${GROUP_PATH}` };
const GROUP_PLACE = {
  name: GROUP_NAME,
  description: `Informações, serviços e comunidade do ${GROUP_NAME}`,
};

test.describe("SEO onda 29 — JSON-LD territorial em runtime (preview)", () => {
  test.setTimeout(300_000);

  test("hub do grupo emite Place, BreadcrumbList e WebSite com SearchAction", async ({
    page,
  }) => {
    await mockTerritoryResolution(page);
    await expectOwnHead(page, GROUP_PATH, `${GROUP_NAME} | Achegue-se`, GROUP_PATH, {
      logPrefix: "onda29",
    });
    const scripts = await expectJsonLdTypes(page, GROUP_PATH, [
      "Place",
      "BreadcrumbList",
      "WebSite",
    ]);
    expect(scripts).toHaveLength(3);
    expectPlace(scripts, { ...GROUP_PLACE, url: `${ORIGIN}${GROUP_PATH}` });
    expectBreadcrumb(scripts, [CITY_CRUMB, GROUP_CRUMB]);
    expectWebSite(scripts);
  });

  test("hub de bairro emite Place com geo, BreadcrumbList e WebSite", async ({
    page,
  }) => {
    await mockTerritoryResolution(page);
    await expectOwnHead(
      page,
      DISTRICT_PATH,
      "Nordeste de Amaralina | Achegue-se",
      DISTRICT_PATH,
      { logPrefix: "onda29" },
    );
    const scripts = await expectJsonLdTypes(page, DISTRICT_PATH, [
      "Place",
      "BreadcrumbList",
      "WebSite",
    ]);
    expect(scripts).toHaveLength(3);
    expectPlace(scripts, {
      name: "Nordeste de Amaralina",
      description: "Informações, serviços e comunidade de Nordeste de Amaralina",
      url: `${ORIGIN}${DISTRICT_PATH}`,
      geo: {
        "@type": "GeoCoordinates",
        latitude: -13.00912935,
        longitude: -38.47367582,
      },
    });
    expectBreadcrumb(scripts, [
      CITY_CRUMB,
      { name: "Nordeste de Amaralina", item: `${ORIGIN}${DISTRICT_PATH}` },
    ]);
    expectWebSite(scripts);
  });

  test("empresas no grupo emite Place e BreadcrumbList com o modulo, sem WebSite", async ({
    page,
  }) => {
    await mockTerritoryResolution(page);
    const path = `${GROUP_PATH}/empresas`;
    await expectOwnHead(
      page,
      path,
      `Achegue-se ${GROUP_NAME} | Empresas em Salvador`,
      path,
      { logPrefix: "onda29" },
    );
    const scripts = await expectJsonLdTypes(page, path, ["Place", "BreadcrumbList"]);
    expect(scripts).toHaveLength(2);
    expectPlace(scripts, { ...GROUP_PLACE, url: `${ORIGIN}${path}` });
    expectBreadcrumb(scripts, [
      CITY_CRUMB,
      GROUP_CRUMB,
      { name: "Empresas", item: `${ORIGIN}${path}` },
    ]);
    expectNoWebSite(scripts);
  });

  test("mapa no grupo emite Place e BreadcrumbList com o modulo, sem WebSite", async ({
    page,
  }) => {
    await mockTerritoryResolution(page);
    await mockGroupRollouts(page);
    const path = `${GROUP_PATH}/mapa`;
    await expectOwnHead(page, path, `Achegue-se ${GROUP_NAME} | Mapa em Salvador`, path, {
      logPrefix: "onda29",
    });
    const scripts = await expectJsonLdTypes(page, path, ["Place", "BreadcrumbList"]);
    expect(scripts).toHaveLength(2);
    expectPlace(scripts, { ...GROUP_PLACE, url: `${ORIGIN}${path}` });
    expectBreadcrumb(scripts, [
      CITY_CRUMB,
      GROUP_CRUMB,
      { name: "Mapa", item: `${ORIGIN}${path}` },
    ]);
    expectNoWebSite(scripts);
  });

  test("busca no grupo emite Place e BreadcrumbList com o modulo, sem WebSite", async ({
    page,
  }) => {
    await mockTerritoryResolution(page);
    const path = `${GROUP_PATH}/busca`;
    await expectOwnHead(page, path, `Achegue-se ${GROUP_NAME} | Busca em Salvador`, path, {
      logPrefix: "onda29",
    });
    const scripts = await expectJsonLdTypes(page, path, ["Place", "BreadcrumbList"]);
    expect(scripts).toHaveLength(2);
    expectPlace(scripts, { ...GROUP_PLACE, url: `${ORIGIN}${path}` });
    expectBreadcrumb(scripts, [
      CITY_CRUMB,
      GROUP_CRUMB,
      { name: "Busca", item: `${ORIGIN}${path}` },
    ]);
    expectNoWebSite(scripts);
  });

  test("modulo pausado (gastronomia) nao emite BreadcrumbList nem WebSite", async ({
    page,
  }) => {
    await mockTerritoryResolution(page);
    const path = `${GROUP_PATH}/gastronomia`;
    await page.goto(path, { waitUntil: "domcontentloaded" });
    // A rota do modulo pausado cai no NotFound do app: espera o head
    // dele estabilizado (titulo do NotFound + robots noindex).
    await expect
      .poll(
        async () => {
          const head = await readHead(page);
          return head.title.includes("Página não encontrada") &&
            (head.robots ?? "").includes("noindex")
            ? head.title
            : "";
        },
        { timeout: 90_000 },
      )
      .not.toBe("");
    const scripts = await readJsonLd(page);
    console.log(
      `[onda29] ${path} ->`,
      JSON.stringify(scripts.map((script) => script["@type"])),
    );
    // Os portoes do TerritorialSEO: BreadcrumbList so em indexavel e
    // WebSite so na landing — nenhum dos dois vaza pra superficie
    // pausada/noindex. (O Place observado na sonda fica registrado no
    // relatorio como inconsistencia do layout x NotFound, sem assert.)
    expect(byType(scripts, "BreadcrumbList")).toHaveLength(0);
    expect(byType(scripts, "WebSite")).toHaveLength(0);
  });

  test("hub da cidade nao emite JSON-LD territorial (controle negativo)", async ({
    page,
  }) => {
    await mockTerritoryResolution(page);
    await expectOwnHead(page, "/ba/salvador", "Salvador | Achegue-se", "/ba/salvador", {
      logPrefix: "onda29",
    });
    // O hub da cidade usa o TerritorialFallbackSEO (canonical+robots),
    // que nao emite structured data: nenhum Place/Breadcrumb/WebSite
    // pode nascer ali — nem atrasado, depois do head estabilizado.
    await page.waitForTimeout(3000);
    const scripts = await readJsonLd(page);
    expect(scripts).toHaveLength(0);
  });
});
