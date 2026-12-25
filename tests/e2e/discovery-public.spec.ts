import { expect, test } from "@playwright/test";
import {
  expectRouteReady,
  openPublicRoute,
} from "./support/publicRouteAssertions";

// Onda E2E 9: primeira cobertura pública das superfícies de descoberta
// ativas do MVP — /mapa e /perto-de-mim (horizontais mapa/perto de mim,
// ligadas por `mapEnabled`/`nearbyEnabled` no AppLayoutRoutes) — e das
// página pública /como-funciona, que nenhuma spec pública
// da lane visitava (institutional cobre /sobre, /contato, /termos,
// /privacidade, /dpo e /aceitar-termos; a lane de SEO provou só o head
// destas rotas, nunca o corpo renderizado).
//
// Contratos medidos na sonda da onda (Chromium real contra o preview,
// sem backend): as três rotas resolvem com main presente, sem loader
// bloqueante e sem a tela de falha de inicialização.
test.describe("discovery public routes", () => {
  test.setTimeout(180_000);

  test("/mapa renders the territory map shell", async ({ page }) => {
    await openPublicRoute(page, "/mapa", { dismissConsent: true });

    await expectRouteReady(page, {
      expectedUrlPart: "/mapa",
      // Casca real servida: título da moldura e busca do mapa. Tiles do
      // mapa dependem de rede externa
      // e NÃO fazem parte do contrato — a casca é o que a rota deve
      // sempre entregar.
      readyPattern: /Buscar no mapa|lugares|Mapa/i,
      mainSelector: "main#main-content",
    });
    await expect(
      page.getByRole("heading", { name: "Mapa", exact: true }),
    ).toBeVisible({ timeout: 30_000 });
  });

  test("/perto-de-mim offers address and GPS entry without geolocation", async ({
    page,
  }) => {
    await openPublicRoute(page, "/perto-de-mim", { dismissConsent: true });

    await expectRouteReady(page, {
      expectedUrlPart: "/perto-de-mim",
      // Sem geolocalização concedida e sem backend, o estado honesto
      // da NearbyPage é o formulário de entrada: pergunta onde buscar
      // e oferece os dois caminhos (endereço ou GPS). Inventar lista
      // de empresas aqui seria o defeito — a spec trava a entrada.
      readyPattern: /Onde você quer buscar\?/i,
      mainSelector: "main#main-content",
    });
    await expect(
      page.getByRole("button", { name: "Buscar", exact: true }),
    ).toBeVisible({ timeout: 30_000 });
    await expect(
      page.getByRole("button", { name: /Usar minha localização/i }),
    ).toBeVisible({ timeout: 30_000 });
  });

  test("/como-funciona explains the product in public copy", async ({
    page,
  }) => {
    await openPublicRoute(page, "/como-funciona", { dismissConsent: true });

    await expectRouteReady(page, {
      expectedUrlPart: "/como-funciona",
      readyPattern: /Primeiro você olha\./i,
      mainSelector: "main#main-content",
    });
    await expect(
      page.getByRole("heading", {
        name: "Como funciona",
          exact: true,
      }),
    ).toBeVisible({ timeout: 30_000 });
  });

});
