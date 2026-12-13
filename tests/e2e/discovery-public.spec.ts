import { expect, test } from "@playwright/test";
import {
  expectRouteReady,
  hasMainLandmark,
  openPublicRoute,
} from "./support/publicRouteAssertions";

// Onda E2E 9: primeira cobertura pública das superfícies de descoberta
// ativas do MVP — /mapa e /perto-de-mim (horizontais mapa/perto de mim,
// ligadas por `mapEnabled`/`nearbyEnabled` no AppLayoutRoutes) — e das
// páginas públicas /como-funciona e /status, que nenhuma spec pública
// da lane visitava (institutional cobre /sobre, /contato, /termos,
// /privacidade, /dpo e /aceitar-termos; a lane de SEO provou só o head
// destas rotas, nunca o corpo renderizado).
//
// Contratos medidos na sonda da onda (Chromium real contra o preview,
// sem backend): as quatro rotas resolvem com main presente, sem loader
// bloqueante e sem a tela de falha de inicialização.
test.describe("discovery public routes", () => {
  test.setTimeout(180_000);

  test("/mapa renders the territory map shell", async ({ page }) => {
    await openPublicRoute(page, "/mapa", { dismissConsent: true });

    await expectRouteReady(page, {
      expectedUrlPart: "/mapa",
      // Cópia real do MapaPageV4 servido: título da região + convite a
      // explorar o território. Tiles do mapa dependem de rede externa
      // e NÃO fazem parte do contrato — a casca é o que a rota deve
      // sempre entregar.
      readyPattern: /Explore o território/i,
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
      page.getByRole("button", { name: /Usar endereço/i }),
    ).toBeVisible({ timeout: 30_000 });
    await expect(
      page.getByRole("button", { name: /Usar GPS/i }),
    ).toBeVisible({ timeout: 30_000 });
  });

  test("/como-funciona explains the product in public copy", async ({
    page,
  }) => {
    await openPublicRoute(page, "/como-funciona", { dismissConsent: true });

    await expectRouteReady(page, {
      expectedUrlPart: "/como-funciona",
      // Herói real da ComoFuncionaPage: o H1 é "Primeiro você
      // conhece.<br/>Depois, encontra." — o <br> vira quebra de
      // linha no innerText, então o pattern cobre a primeira frase
      // e o nome acessível do H1 (que normaliza a quebra) prova o
      // herói inteiro na asserção seguinte.
      readyPattern: /Primeiro você conhece\./i,
      mainSelector: "main#main-content",
    });
    await expect(
      page.getByRole("heading", {
        name: /Primeiro você conhece\. Depois, encontra\./i,
      }),
    ).toBeVisible({ timeout: 30_000 });
  });

  test("/status publishes the honest unpublished state", async ({ page }) => {
    await openPublicRoute(page, "/status", { dismissConsent: true });

    // A StatusPage usa <main> sem o id `main-content` do shell
    // institucional — divergência de consistência registrada no
    // relatório da onda; a spec prova o landmark que existe, sem
    // fingir o id.
    await expectRouteReady(page, {
      expectedUrlPart: "/status",
      readyPattern: /Status da plataforma/i,
      mainSelector: "main",
    });
    await expect
      .poll(() => hasMainLandmark(page, "main"), { timeout: 30_000 })
      .toBe(true);
    // Estado fail-closed honesto: sem fonte pública de
    // disponibilidade, a página declara isso em vez de inventar
    // uptime/latência. Travar a declaração é a garantia.
    await expect(
      page.getByText(/ainda não possui uma fonte pública dedicada/i),
    ).toBeVisible({ timeout: 30_000 });
  });
});
