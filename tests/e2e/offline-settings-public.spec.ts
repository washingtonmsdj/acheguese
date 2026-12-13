import { expect, test } from "@playwright/test";
import {
  expectRouteReady,
  openPublicRoute,
  readBodyText,
  readTitle,
} from "./support/publicRouteAssertions";

// Onda E2E 12: /offline-settings (OfflineSettingsPage, "Modo
// offline") — rota pública do AppLayoutRoutes (sem ProtectedRoute)
// que NENHUMA spec visitava. A página é 100% client-side (nenhuma
// chamada de backend): casca PublicInfoPageShell + estado do
// useOfflineMode. Contratos medidos nas sondas da onda (Chromium
// real contra o preview, contexto fresco, logs run1/run2):
//
// - A casca renderiza completa: main#main-content (landmark único),
//   título "Modo offline", H2 "Contatos, avisos e dados essenciais
//   no aparelho" e os cartões de status, contatos, edifício e avisos.
// - Estado assentado honesto do contexto fresco: Conexão "Rede ativa
//   e sincronização disponível.", Dados salvos "Nenhum pacote
//   offline salvo." (+ "Nenhum dado offline salvo" do
//   OfflineDataStatus) e "Limpar cache" desabilitado — nada salvo,
//   nada pra limpar.
// - DEFEITO DE PRODUTO travado como contrato atual (relatório da
//   onda): o tile "Service worker" NUNCA sai de "Ainda não
//   inicializado." e "Salvar offline" fica desabilitado pra sempre
//   numa visita fresca — provado por 90s de amostragem com
//   navigator.serviceWorker.getRegistration() === undefined em
//   todas as amostras. Causa raiz no código: o único
//   serviceWorker.register('/sw.js') de produção vive no PushService
//   (opt-in de push); nada registra SW no boot, então o
//   serviceWorker.ready do useOfflineMode nunca resolve. A ação
//   principal da página só destrava pra quem já ativou push antes.
//   A spec trava o estado real; corrigir o registro no boot é
//   decisão de produto/integração (muda o cache do app inteiro).
// - Os valores pré-preenchidos dos formulários (contatos e avisos de
//   um condomínio-modelo) são conteúdo de demonstração hardcoded na
//   página — a spec prova estrutura e comportamento dos campos, NÃO
//   trava esses valores como verdade do produto.
test.describe("offline settings public route", () => {
  test.setTimeout(300_000);

  test("/offline-settings renders the full offline shell with its forms", async ({
    page,
  }) => {
    await openPublicRoute(page, "/offline-settings", {
      dismissConsent: true,
    });

    await expectRouteReady(page, {
      expectedUrlPart: "/offline-settings",
      readyPattern: /Contatos, avisos e dados essenciais no aparelho/i,
      mainSelector: "main#main-content",
    });
    await expect
      .poll(async () => readTitle(page), { timeout: 30_000 })
      .toBe("Modo offline");
    // Landmark único: a casca pública é o único <main> da rota.
    await expect
      .poll(
        async () =>
          page.evaluate(() => document.querySelectorAll("main").length),
        { timeout: 30_000 },
      )
      .toBe(1);

    await expect(
      page.getByRole("heading", { name: "Modo offline", exact: true }),
    ).toBeVisible({ timeout: 30_000 });
    for (const card of [
      "Status do modo offline",
      "Contatos de emergência",
      "Informações do edifício",
      "Avisos importantes",
      "Como usar bem",
    ]) {
      await expect(
        page.getByRole("heading", { name: card, exact: true }),
      ).toBeVisible({ timeout: 30_000 });
    }

    // Formulários vivos: os campos editáveis aceitam digitação e o
    // campo de emergência pública é somente-leitura por desenho.
    const portaria = page.getByLabel("Portaria", { exact: true });
    await expect(portaria).toBeEnabled({ timeout: 30_000 });
    await portaria.fill("(71) 3000-0000");
    await expect(portaria).toHaveValue("(71) 3000-0000");
    await expect(
      page.getByLabel("Síndico", { exact: true }),
    ).toBeEnabled({ timeout: 30_000 });
    await expect(
      page.getByLabel("Emergência pública", { exact: true }),
    ).toBeDisabled({ timeout: 30_000 });
    await expect(
      page.getByLabel("Nome do edifício", { exact: true }),
    ).toBeEnabled({ timeout: 30_000 });
    await expect(
      page.getByLabel("CEP", { exact: true }),
    ).toBeEnabled({ timeout: 30_000 });
  });

  test("/offline-settings settles in the honest fresh state: nothing saved, save unreachable without a service worker", async ({
    page,
  }) => {
    await openPublicRoute(page, "/offline-settings", {
      dismissConsent: true,
    });

    // Os três tiles assentam no estado real do contexto fresco.
    await expect
      .poll(async () => readBodyText(page), { timeout: 120_000 })
      .toMatch(/Rede ativa e sincronização disponível\./i);
    const text = await readBodyText(page);
    expect(text).toMatch(/Nenhum pacote offline salvo\./i);
    expect(text).toMatch(/Nenhum dado offline salvo/i);
    // Contexto fresco: nenhuma chave salva no aparelho.
    await expect
      .poll(
        async () =>
          page.evaluate(() =>
            window.localStorage.getItem("offline_critical_data"),
          ),
        { timeout: 30_000 },
      )
      .toBeNull();

    // Sem nada salvo, limpar não é oferecido.
    await expect(
      page.getByRole("button", { name: /Limpar cache/i }),
    ).toBeDisabled({ timeout: 30_000 });

    // O service worker nunca é registrado nesta sessão (prova no
    // navegador, não no relógio): sem registration, o
    // serviceWorker.ready nunca resolve, o tile fica em "Ainda não
    // inicializado." e salvar segue desabilitado. É o defeito
    // registrado no relatório — a spec trava o comportamento real
    // até a correção de produto registrar o SW no boot.
    await expect
      .poll(
        async () =>
          page.evaluate(async () =>
            "serviceWorker" in navigator
              ? Boolean(await navigator.serviceWorker.getRegistration())
              : null,
          ),
        { timeout: 30_000 },
      )
      .toBe(false);
    const settled = await readBodyText(page);
    expect(settled).toMatch(/Ainda não inicializado\./i);
    expect(settled).not.toMatch(/Cache local pronto para uso\./i);
    await expect(
      page.getByRole("button", { name: /Salvar offline/i }),
    ).toBeDisabled({ timeout: 30_000 });
  });
});
