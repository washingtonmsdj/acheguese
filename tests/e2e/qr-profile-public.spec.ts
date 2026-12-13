import { expect, test } from "@playwright/test";
import {
  openPublicRoute,
  readBodyText,
} from "./support/publicRouteAssertions";

// Onda E2E 11: superfícies públicas de resolução — /q/:token
// (QrResolverPage) e /u/:username (ProfilePublicRoute) — que nenhuma
// spec pública da lane visitava. As duas dependem de backend pra
// resolver; sem backend, o contrato honesto é o estado de erro de
// cada uma, medido na sonda da onda (Chromium real contra o preview):
//
// - /q/<token inexistente>: a resolução falha no PostgREST e o
//   QrCodeService devolve erro -> a página mostra "QR Code Inválido"
//   + "QR Code não encontrado" + a saída "Voltar para página
//   inicial", sem redirect e sem fingir destino. A página é enxuta
//   (fora do AppLayout): NÃO há landmark <main> — medido na sonda.
// - /u/<username inexistente>: o getByUsername LANÇA no erro do
//   PostgREST (profile.queries), então sem backend a query entra em
//   erro (não em "não encontrado"): a página mostra o estado de erro
//   com role="alert" — "Não foi possível carregar o perfil" +
//   "Não conseguimos consultar os dados agora. Tente novamente." +
//   o botão "Tentar novamente". O 404 ("Perfil não encontrado") só
//   existe com backend alcançável devolvendo zero linhas; sem
//   backend ele NÃO pode aparecer — a spec trava essa ausência.
//   Também sem landmark <main> no estado assentado (medido).
test.describe("qr resolver and public profile routes", () => {
  test.setTimeout(300_000);

  test("/q with an unknown token renders the invalid-QR error state", async ({
    page,
  }) => {
    await openPublicRoute(page, "/q/token-inexistente-onda11", {
      dismissConsent: true,
    });

    await expect
      .poll(async () => readBodyText(page), { timeout: 120_000 })
      .toMatch(/QR Code Inválido/i);
    const text = await readBodyText(page);
    expect(text).toMatch(/QR Code não encontrado/i);
    expect(text).not.toMatch(/Processando QR Code/i);
    expect(page.url()).toContain("/q/token-inexistente-onda11");

    await expect(
      page.getByRole("heading", { name: "QR Code Inválido" }),
    ).toBeVisible({ timeout: 30_000 });
    await expect(
      page.getByRole("link", { name: /Voltar para página inicial/i }),
    ).toBeVisible({ timeout: 30_000 });
  });

  test("/u without a backend renders the load-error state, never a fake 404", async ({
    page,
  }) => {
    await openPublicRoute(page, "/u/usuario-inexistente-onda11", {
      dismissConsent: true,
    });

    // A consulta falha (backend inalcançável) e, após as retentativas
    // do React Query, o estado assentado é o de erro com alert.
    await expect
      .poll(async () => readBodyText(page), { timeout: 180_000 })
      .toMatch(/Não foi possível carregar o perfil/i);
    const text = await readBodyText(page);
    expect(text).toMatch(/Não conseguimos consultar os dados agora/i);
    expect(text).not.toMatch(/Carregando perfil/i);
    // Sem backend, declarar "não encontrado" seria mentira: o 404 só
    // é honesto quando a consulta responde zero linhas.
    expect(text).not.toMatch(/Perfil não encontrado/i);
    expect(page.url()).toContain("/u/usuario-inexistente-onda11");

    await expect(page.getByRole("alert")).toContainText(
      /Não foi possível carregar o perfil/i,
    );
    const retry = page.getByRole("button", { name: /Tentar novamente/i });
    await expect(retry).toBeVisible({ timeout: 30_000 });

    // A retentativa repete a consulta e o estado honesto persiste:
    // o botão volta a habilitar (isFetching termina) e o erro segue.
    await retry.click();
    await expect(retry).toBeEnabled({ timeout: 180_000 });
    await expect(page.getByRole("alert")).toContainText(
      /Não foi possível carregar o perfil/i,
    );
  });
});
