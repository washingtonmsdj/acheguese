import { expect, test } from "@playwright/test";
import { expectNoSeriousA11yViolations } from "./support/axeAssertions";
import {
  expectMobilePublicSurface,
  expectNotFoundPublicRoute,
} from "./support/publicRouteAssertions";
import {
  E2E_BUSINESS,
  installBusinessRouteFixtures,
} from "./support/businessRouteFixtures";

type MobilePublicRoute = {
  path: string;
  readyPattern: RegExp;
  // Ausente = landmark padrão "main" de expectMobilePublicSurface.
  mainSelector?: string;
};

const MOBILE_PUBLIC_ROUTES: readonly MobilePublicRoute[] = [
  {
    path: "/",
    readyPattern: /O seu bairro inteiro, em um só lugar/i,
  },
  {
    path: "/login",
    readyPattern: /Bem-vindo de volta|Entrar/i,
    mainSelector: "main#main-content",
  },
  {
    path: "/cadastro",
    readyPattern: /Achegue-se|Crie sua conta/i,
    mainSelector: "main#main-content",
  },
  {
    path: "/sobre",
    readyPattern: /Sobre o Achegue-se/i,
    mainSelector: "main#main-content",
  },
  {
    path: "/contato",
    readyPattern: /Fale com a gente|Entre em contato/i,
    mainSelector: "main#main-content",
  },
  {
    path: E2E_BUSINESS.publicPath,
    readyPattern: /Oficina Horizonte E2E|Empresa|Comercio|Comércio|Detalhes/i,
  },
  {
    path: "/termos",
    readyPattern: /Termos de uso|Regras contratuais para uso do Achegue-se/i,
    mainSelector: "main#main-content",
  },
  {
    path: "/privacidade",
    readyPattern:
      /Política de privacidade|Como o Achegue-se trata dados pessoais/i,
    mainSelector: "main#main-content",
  },
  {
    path: "/dpo",
    readyPattern:
      /Seus dados pessoais/i,
    mainSelector: "main#main-content",
  },
];

const TABLET_PUBLIC_ROUTES = [
  MOBILE_PUBLIC_ROUTES[0],
  MOBILE_PUBLIC_ROUTES[1],
  MOBILE_PUBLIC_ROUTES[3],
] as const;

const PAUSED_PRODUCT_ROUTES = [
  "/servicos/ba/salvador/complexo-do-nordeste-de-amaralina",
  "/comunidade/ba/salvador/feed",
  "/gastronomia/ba/salvador",
  "/classificados/ba/salvador",
] as const;

test.setTimeout(120_000);

test.describe("Mobile core public layout", () => {
  test("raiz em 320px expõe apenas os caminhos ativos do MVP", async ({
    page,
  }) => {
    await expectMobilePublicSurface(page, {
      path: "/",
      readyPattern: /O seu bairro inteiro, em um só lugar/i,
      viewport: { width: 320, height: 800 },
    });

    await expect(
      page.getByRole("link", { name: /Achegue-se — início/i }).first(),
    ).toBeVisible();
    await expect(page.getByRole("search")).toBeVisible();

    for (const pausedLabel of ["Comunidades", "Classificados", "Vagas"]) {
      await expect(
        page.getByRole("link", { name: pausedLabel, exact: true }),
      ).toHaveCount(0);
    }

    const layout = await page.evaluate(() => ({
      overflow: document.documentElement.scrollWidth - window.innerWidth,
      font: getComputedStyle(document.querySelector("h1")!).fontFamily,
      loaded: document.fonts.check("16px Figtree"),
    }));

    expect(layout.overflow).toBe(0);
    expect(layout.font).toContain("Figtree");
    expect(layout.loaded).toBe(true);
  });

  for (const route of MOBILE_PUBLIC_ROUTES) {
    test(`${route.path} em 360px`, async ({ page }) => {
      if (route.path === E2E_BUSINESS.publicPath) {
        await installBusinessRouteFixtures(page);
      }
      await expectMobilePublicSurface(page, {
        path: route.path,
        expectedUrlPart: route.path,
        readyPattern: route.readyPattern,
        mainSelector: route.mainSelector,
      });
    });
  }

  for (const route of TABLET_PUBLIC_ROUTES) {
    test(`${route.path} em 768px`, async ({ page }) => {
      await expectMobilePublicSurface(page, {
        path: route.path,
        expectedUrlPart: route.path,
        readyPattern: route.readyPattern,
        mainSelector: route.mainSelector,
        viewport: { width: 768, height: 1024 },
      });
    });
  }

  test("domínios pausados permanecem fora do grafo público mobile", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 360, height: 800 });

    for (const path of PAUSED_PRODUCT_ROUTES) {
      await expectNotFoundPublicRoute(page, path);
    }
  });

  test("raiz ativa não tem violações axe sérias em 360px", async ({ page }) => {
    await expectMobilePublicSurface(page, {
      path: "/",
      readyPattern: /O seu bairro inteiro, em um só lugar/i,
    });

    await expectNoSeriousA11yViolations(page);
  });
});
