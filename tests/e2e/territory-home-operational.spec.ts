import { expect, test, type BrowserContext, type Page } from "@playwright/test";
import {
  HOME_BUSINESS,
  installTerritoryHomeFixtures,
} from "./support/territoryHomeFixtures";

interface BrowserHealthProbe {
  assertHealthy(): void;
}

function observeBrowserHealth(page: Page): BrowserHealthProbe {
  const pageErrors: string[] = [];
  const failedAppRequests: string[] = [];

  page.on("pageerror", (error) => pageErrors.push(error.message));
  page.on("response", (response) => {
    const url = response.url();
    const isRelevant =
      url.startsWith("http://127.0.0.1") ||
      url.includes("/rest/v1/") ||
      url.includes("/auth/v1/");

    if (isRelevant && response.status() >= 400) {
      failedAppRequests.push(String(response.status()) + " " + url);
    }
  });

  return {
    assertHealthy() {
      expect(pageErrors, "erros não tratados no navegador").toEqual([]);
      expect(failedAppRequests, "requests críticos com falha").toEqual([]);
    },
  };
}

async function expectNoHorizontalOverflow(page: Page): Promise<void> {
  const dimensions = await page.evaluate(() => ({
    clientWidth: document.documentElement.clientWidth,
    scrollWidth: document.documentElement.scrollWidth,
  }));

  expect(dimensions.scrollWidth).toBeLessThanOrEqual(
    dimensions.clientWidth + 1,
  );
}

async function gotoApp(page: Page, path: string): Promise<void> {
  await page.goto(path, {
    waitUntil: "domcontentloaded",
    timeout: 60_000,
  });
}

async function enablePreciseGeolocation(
  context: BrowserContext,
): Promise<void> {
  await context.grantPermissions(["geolocation"]);
  await context.setGeolocation({
    latitude: -13.0091,
    longitude: -38.4737,
    accuracy: 15,
  });
}

test.describe("MVP público — Empresas + Mapa + Perto de mim + Busca", () => {
  test.describe.configure({ timeout: 120_000 });

  test.beforeEach(async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await installTerritoryHomeFixtures(page);
  });

  test("raiz apresenta a home do portal do Complexo", async ({
    page,
  }) => {
    const health = observeBrowserHealth(page);

    await gotoApp(page, "/");

    await expect(
      page.getByRole("heading", {
        name: "O seu bairro inteiro, em um só lugar.",
      }),
    ).toBeVisible({ timeout: 30_000 });

    const main = page.getByRole("main").first();
    const complex = main.getByRole("navigation", { name: "O que tem no Complexo" });
    await expect(complex.getByRole("link", { name: /^Comércio: \d+ empresas$/ })).toHaveAttribute(
      "href",
      "/comercio",
    );
    await expect(complex.getByRole("link", { name: /^Serviços: \d+ lugares$/ })).toHaveAttribute(
      "href",
      "/servicos",
    );
    await expect(
      main.getByRole("link", { name: "Ver tudo no mapa", exact: true }),
    ).toHaveAttribute(
      "href",
      "/ba/salvador/complexo-do-nordeste-de-amaralina/mapa",
    );

    // Superficies de modulos que o portal nao serve ficam fora da home.
    for (const pausedSurface of [
      "/classificados",
      "/vagas",
      "/eventos",
      "/educacao",
      "/comunidade",
      "/cupons",
      "/mobilidade",
    ]) {
      await expect(
        main.locator('a[href^="' + pausedSurface + '"]'),
      ).toHaveCount(0);
    }

    await expectNoHorizontalOverflow(page);

    // No computador as áreas ficam no topo; no celular, na navegação do Complexo.
    await page.setViewportSize({ width: 1440, height: 1000 });
    const portalNav = page
      .getByRole("navigation", { name: "Navegação principal" })
      .first();

    for (const [label, href] of [
      ["Serviços", "/servicos"],
      ["Comércio", "/comercio"],
      ["Gastronomia", "/gastronomia"],
      ["Agenda", "/agenda"],
      ["Cultura", "/cultura"],
      ["Oportunidades", "/oportunidades"],
    ] as const) {
      await expect(
        portalNav.getByRole("link", { name: label, exact: true }),
      ).toHaveAttribute("href", href);
    }
    await expectNoHorizontalOverflow(page);
    health.assertHealthy();
  });

  test("Home territorial compõe somente o núcleo do MVP", async ({ page }) => {
    const health = observeBrowserHealth(page);

    await gotoApp(page, "/ba/salvador/nordeste-de-amaralina");

    await expect(
      page.getByRole("heading", { name: "Nordeste de Amaralina", exact: true }),
    ).toBeVisible({ timeout: 30_000 });

    const main = page.getByRole("main").first();
    const territorialShortcuts = page.getByLabel("Atalhos do território");
    await expect(
      territorialShortcuts.getByRole("link", { name: "Empresas", exact: true }),
    ).toHaveAttribute("href", "/ba/salvador/nordeste-de-amaralina/empresas");
    await expect(
      territorialShortcuts.getByRole("link", { name: "Mapa", exact: true }),
    ).toHaveAttribute("href", "/ba/salvador/nordeste-de-amaralina/mapa");
    await expect(
      territorialShortcuts.getByRole("link", { name: "Perto de mim", exact: true }),
    ).toHaveAttribute("href", "/ba/salvador/nordeste-de-amaralina/perto-de-mim");
    await expect(
      territorialShortcuts.getByRole("link", { name: "Buscar", exact: true }),
    ).toHaveAttribute("href", "/ba/salvador/nordeste-de-amaralina/busca");

    // A home territorial compoe so o nucleo (Empresas/Mapa/Perto/Busca);
    // as areas do portal (/servicos, /gastronomia, /agenda) vivem na raiz.
    for (const staleSurface of [
      "/comunidade",
      "/classificados",
      "/servicos",
      "/eventos",
      "/vagas",
    ]) {
      await expect(main.locator('a[href^="' + staleSurface + '"]')).toHaveCount(
        0,
      );
    }

    await expectNoHorizontalOverflow(page);
    health.assertHealthy();
  });

  test("Busca expõe categorias dos módulos ativos e não as pausadas", async ({ page }) => {
    const health = observeBrowserHealth(page);

    await gotoApp(page, "/ba/salvador/nordeste-de-amaralina/busca");

    await expect(
      page
        .getByRole("region", { name: "Buscar", exact: true })
        .getByRole("heading", { name: "Buscar", exact: true }),
    ).toBeVisible({ timeout: 30_000 });
    await expect(
      page.getByRole("button", { name: "restaurantes", exact: true }),
    ).toBeVisible();

    // Servicos, gastronomia e eventos sao modulos ativos do portal
    // (decisao do dono 2026-12-13): categorias e colecoes aparecem.
    const shortcuts = page.getByRole("region", { name: "Ir direto", exact: true });
    for (const active of ["Empresas", "Serviços", "Gastronomia", "Eventos"]) {
      await expect(shortcuts.getByText(active, { exact: true })).toBeVisible();
    }

    for (const paused of ["Comunidades", "Classificados", "Oportunidades", "Posts"]) {
      await expect(page.getByText(paused, { exact: true })).toHaveCount(0);
    }

    for (const activeSuggestion of ["farmácia", "pedreiro"]) {
      await expect(
        page.getByRole("button", { name: activeSuggestion, exact: true }),
      ).toBeVisible();
    }

    for (const pausedSuggestion of [
      "comunidade nordeste de amaralina",
      "pedreiro nordeste de amaralina",
      "bicicleta usada",
      "vagas perto de mim",
    ]) {
      await expect(
        page.getByRole("button", { name: pausedSuggestion, exact: true }),
      ).toHaveCount(0);
    }

    await expectNoHorizontalOverflow(page);
    health.assertHealthy();
  });

  test("Empresas usa dados públicos reais do fixture e integra com o Mapa", async ({
    page,
  }) => {
    const health = observeBrowserHealth(page);

    await gotoApp(page, "/ba/salvador/nordeste-de-amaralina/empresas");

    await expect(
      page
        .getByRole("region", { name: "Empresas", exact: true })
        .getByRole("heading", { name: "Empresas", exact: true }),
    ).toBeVisible({ timeout: 30_000 });

    await expect(page.getByText(HOME_BUSINESS.business_name).first()).toBeVisible({ timeout: 30_000 });
    await expect(
      page.getByRole("heading", { name: "1 empresa encontrada", exact: true }),
    ).toBeVisible({ timeout: 30_000 });

    const mapLink = page.getByRole("link", { name: /Ver no mapa/i }).first();
    await expect(mapLink).toHaveAttribute("href", /\/mapa/);

    await expect(
      page
        .getByLabel("Atalhos do território")
        .getByRole("link", { name: "Perto de mim", exact: true }),
    ).toHaveAttribute("href", "/ba/salvador/nordeste-de-amaralina/perto-de-mim");
    await expect(page.locator('a[href^="/recomendacoes"]')).toHaveCount(0);
    await expect(page.getByText("Indicar negocio", { exact: true })).toHaveCount(0);

    await expectNoHorizontalOverflow(page);
    health.assertHealthy();
  });

  test("Mapa mantém somente Business como layer pública do MVP", async ({
    page,
  }) => {
    const health = observeBrowserHealth(page);

    await gotoApp(page, "/ba/salvador/nordeste-de-amaralina/mapa");

    await expect(page.locator('[data-page="mapa-v4"]')).toBeVisible({
      timeout: 30_000,
    });

    const relatedModules = page.getByLabel("Atalhos do território");
    await expect(
      relatedModules.getByRole("link", { name: "Empresas" }),
    ).toBeVisible();
    await expect(
      relatedModules.getByRole("link", { name: "Perto de mim" }),
    ).toHaveAttribute("href", "/ba/salvador/nordeste-de-amaralina/perto-de-mim");

    // Atalhos do territorio sao o nucleo do MVP (TerritoryModuleNav);
    // areas do portal nao entram aqui mesmo com os modulos ativos.
    for (const paused of ["Gastronomia", "Serviços", "Classificados", "Eventos"]) {
      await expect(relatedModules.getByText(paused, { exact: true })).toHaveCount(
        0,
      );
    }

    await expectNoHorizontalOverflow(page);
    health.assertHealthy();
  });

  test("Perto de mim usa GPS real e resolve Business sem inventar distância", async ({
    context,
    page,
  }) => {
    await enablePreciseGeolocation(context);
    const health = observeBrowserHealth(page);

    await gotoApp(page, "/ba/salvador/nordeste-de-amaralina/perto-de-mim");

    const gpsButton = page.getByRole("button", { name: "Usar minha localização", exact: true });
    await expect(gpsButton).toBeVisible({ timeout: 30_000 });
    await gpsButton.click();

    await expect(page.getByText(HOME_BUSINESS.business_name).first()).toBeVisible({
      timeout: 30_000,
    });
    await expect(
      page.getByRole("button", {
        name: new RegExp(`^${HOME_BUSINESS.business_name}.* 430 m$`),
      }),
    ).toBeVisible();
    await expect(
      page.getByRole("heading", { name: "1 lugar", exact: true }),
    ).toBeVisible();

    const openMapButton = page.getByRole("button", {
      name: "Abrir mapa completo",
      exact: true,
    });
    await expect(openMapButton).toBeVisible();
    await expect(
      page.getByRole("button", { name: /^Buscando perto de Sua localização atual/ }),
    ).toBeVisible();

    await expectNoHorizontalOverflow(page);
    health.assertHealthy();

    await openMapButton.click();
    await expect(page).toHaveURL(/\/ba\/salvador\/nordeste-de-amaralina\/mapa$/);
  });
});
