import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

// Onda 27: trava estatica da prova de runtime das superficies
// territoriais de modulo horizontal (mapa e perto-de-mim dentro do
// grupo). A prova de runtime vive em
// tests/e2e/seo-onda27-runtime-head.spec.ts; esta trava garante que
// (1) os rotulos do SSOT buildTerritorialMetadata seguem os que a spec
// espera em runtime, (2) os dois slugs seguem SEM dono de modulo na
// policy (indexaveis por desenho) e (3) a spec cobre as 2 superficies
// reusando o helper, com a fixture de rollout da disponibilidade.
describe("SEO onda 27 — rotulos horizontais do SSOT territorial", () => {
  const builder = readFileSync(
    "src/core/routing/seo/buildTerritorialMetadata.ts",
    "utf8",
  );

  it("rotulo do mapa no SSOT e 'Mapa'", () => {
    expect(builder).toContain("mapa: {");
    expect(builder).toContain("label: 'Mapa'");
  });

  it("rotulo do perto-de-mim no SSOT e 'Perto de mim'", () => {
    expect(builder).toContain("'perto-de-mim': {");
    expect(builder).toContain("label: 'Perto de mim'");
  });

  it("formato com modulo segue 'Achegue-se <Nome> | <Rotulo> em <Cidade>'", () => {
    expect(builder).toContain(
      "`${BRAND} ${group.name} | ${copy.label} em ${cityName}`",
    );
  });
});

describe("SEO onda 27 — mapa e perto-de-mim sem dono de modulo na policy", () => {
  // territorialSeoPolicy: slugs sem dono em MODULE_SLUG_TO_PRODUCT_MODULE
  // (mapa, perto-de-mim, busca, ranking) sao capacidades horizontais
  // ativas e seguem PUBLIC_ROBOTS — indexaveis mesmo com os modulos de
  // produto pausados. Se um dono for declarado pros dois slugs, o robots
  // muda e a prova de runtime precisa ser revista junto.
  const policy = readFileSync(
    "src/core/routing/seo/territorialSeoPolicy.ts",
    "utf8",
  );

  it("policy nao declara dono pros slugs horizontais", () => {
    const ownerMap = policy.slice(
      policy.indexOf("MODULE_SLUG_TO_PRODUCT_MODULE"),
      policy.indexOf("};", policy.indexOf("MODULE_SLUG_TO_PRODUCT_MODULE")),
    );
    expect(ownerMap).not.toContain("APP_MODULE_SLUGS.map]");
    expect(ownerMap).not.toContain("APP_MODULE_SLUGS.nearby]");
  });

  it("policy documenta os slugs horizontais como indexaveis", () => {
    expect(policy).toContain("mapa, perto-de-mim, busca, ranking");
  });
});

describe("SEO onda 27 — rotas do portal servem as duas superficies no layout", () => {
  it("registro declara map-territory e nearby-territory com as paginas do portal", () => {
    const registry = readFileSync(
      "src/app/routes/sections/AppLayoutRouteRegistry.tsx",
      "utf8",
    );
    expect(registry).toContain('id: "map-territory"');
    expect(registry).toContain('id: "nearby-territory"');
    expect(registry).toContain("<P.TerritorialMapPage />");
    expect(registry).toContain("<P.TerritorialNearbyPortalPage />");
  });

  it("paginas do portal sao o TerritoryHomePage nas views map/nearby", () => {
    const pages = readFileSync(
      "src/app/routes/territorial/ActiveTerritorialModulePages.tsx",
      "utf8",
    );
    expect(pages).toContain('<TerritoryHomePage activeView="map" />');
    expect(pages).toContain('<TerritoryHomePage activeView="nearby" />');
  });

  it("layout territorial renderiza o TerritorialSEO no ramo principal", () => {
    const layout = readFileSync(
      "src/core/routing/components/TerritorialLayout.tsx",
      "utf8",
    );
    expect(layout).toContain(
      "<TerritorialSEO resolved={resolved} baseUrl={baseUrl} />",
    );
  });
});

describe("SEO onda 27 — experiencia embutida nao emite head standalone", () => {
  // Defeito provado em runtime por esta onda: MapaPage/NearbyPage sao
  // as paginas standalone /mapa e /perto-de-mim E as "experiencias"
  // embutidas do portal territorial. Sem o contrato `embedded`, o <SEO>
  // do wrapper montava por ultimo (chunk lazy) e sobrescrevia titulo e
  // canonical da superficie territorial com os da rota standalone — a
  // pagina territorial declarava canonical /mapa e /perto-de-mim. A
  // BuscaPage ja tinha o contrato; mapa/perto-de-mim nao.
  const mapa = readFileSync("src/app/pages/MapaPage.tsx", "utf8");
  const nearby = readFileSync("src/app/pages/NearbyPage.tsx", "utf8");
  const portal = readFileSync("src/app/pages/TerritoryPortalPage.tsx", "utf8");

  it("MapaPage aceita `embedded` e so emite o <SEO> fora do portal", () => {
    expect(mapa).toContain("embedded = false");
    expect(mapa).toContain("const head = embedded ? null : (");
  });

  it("NearbyPage aceita `embedded` e so emite o <SEO> fora do portal", () => {
    expect(nearby).toContain("embedded = false");
    expect(nearby).toContain("embedded ? null : (");
  });

  it("portal passa `embedded` pras experiencias de mapa e perto-de-mim", () => {
    expect(portal).toContain("<TerritoryNearbyExperience embedded />");
    const mapExperience = portal.slice(
      portal.indexOf("<TerritoryMapExperience"),
      portal.indexOf("/>", portal.indexOf("<TerritoryMapExperience")),
    );
    expect(mapExperience).toContain("embedded");
  });

  it("precedente: BuscaPage embutida tambem nao emite o <SEO>", () => {
    const busca = readFileSync("src/app/pages/BuscaPage.tsx", "utf8");
    expect(busca).toContain("embedded = false");
    expect(busca).toContain("if (embedded) return content;");
  });

  it("portal nao tem Helmet proprio: o head e do TerritorialSEO do layout", () => {
    // Segundo defeito provado em runtime por esta onda: removido o
    // vazamento standalone, quem vencia o titulo era o <Helmet>
    // interno do TerritoryPortalPage ("Mapa de <Territorio> |
    // Achegue-se"), nao o SSOT. A pagina so existe dentro do
    // TerritorialLayout, onde o TerritorialSEO ja emite titulo,
    // descricao, canonical, robots e og de todas as views.
    expect(portal).not.toContain('from "react-helmet-async"');
    expect(portal).not.toMatch(/^\s*<Helmet>$/m);
    expect(portal).not.toMatch(/^\s*<title>/m);
  });
});

describe("SEO onda 27 — spec de runtime cobre as 2 superficies horizontais", () => {
  const spec = readFileSync(
    "tests/e2e/seo-onda27-runtime-head.spec.ts",
    "utf8",
  );

  it("spec importa o helper compartilhado", () => {
    expect(spec).toContain('from "./seo-runtime-head-helper"');
  });

  it("spec cobre mapa e perto-de-mim no grupo com os titulos do SSOT", () => {
    for (const expected of [
      "`${GROUP_PATH}/mapa`",
      "`${GROUP_PATH}/perto-de-mim`",
      '"Achegue-se Complexo do Nordeste de Amaralina | Mapa em Salvador"',
      '"Achegue-se Complexo do Nordeste de Amaralina | Perto de mim em Salvador"',
    ]) {
      expect(spec).toContain(expected);
    }
  });

  it("spec declara a fixture de rollout da disponibilidade do grupo", () => {
    expect(spec).toContain("module_rollouts");
    expect(spec).toContain("fixture-group-complexo");
  });
});
