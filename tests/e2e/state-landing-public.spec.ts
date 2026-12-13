import { expect, test } from "@playwright/test";
import {
  hasMainLandmark,
  openPublicRoute,
  readBodyText,
} from "./support/publicRouteAssertions";

// Onda E2E 16: superfície pública nova — a landing de estado
// /:state (StateLandingPage via ActiveStateLandingPage), que
// nenhuma spec de corpo visitava neste repo (a lane de SEO provou
// só o head de /ba, com fixture de PostgREST, na spec dela).
//
// A cadeia real: /:state cai em ActiveStateLandingPage, que injeta
// o NotFound do app como NotFoundComponent. Sem backend alcançável,
// a resolução do estado falha no PostgREST, o LandingService
// devolve null e a página assenta no NotFound honesto do app —
// medido na sonda da onda (Chromium real contra o preview, ~15s):
//
// - H1 "Página não encontrada" + selo "ERRO 404" + a cópia "O
//   endereço que você tentou abrir não existe ou foi movido." +
//   a saída "Voltar para o início", sem redirect (a URL fica /ba).
// - A landing NÃO aparece em forma degradada: nada de H1 com o
//   nome/código do estado, nada de "Cidades ativas" e nada de
//   "Nenhuma cidade disponível" — apresentar a Bahia com zero
//   cidades sem ter conseguido consultar seria inventar o estado.
// - O fallback interno do componente ("Estado não encontrado")
//   também NÃO aparece: quem renderiza é o NotFound injetado.
// - A casca do AppLayout envolve a página: main#main-content
//   presente (a contagem total é 2 — casca + página — divergência
//   de landmark já registrada nas ondas 13/14, sem fingir
//   unicidade). Head (robots/canonical) é superfície da lane de
//   SEO e não é travado aqui; no bundle desta lane, o estado
//   assentado não traz meta robots nem canonical (medido).
//
// O segundo teste trava o mesmo contrato pro slug inexistente
// /zz: estado desconhecido nunca vira landing falsa com o código
// como título — cai no mesmo não-encontrado honesto.
test.describe("state landing public route", () => {
  test.setTimeout(300_000);

  test("/ba without a backend settles on the honest not-found, never a degraded landing", async ({
    page,
  }) => {
    await openPublicRoute(page, "/ba", { dismissConsent: true });

    await expect
      .poll(async () => readBodyText(page), { timeout: 120_000 })
      .toMatch(/Página não encontrada/i);
    const text = await readBodyText(page);
    expect(text).toMatch(/ERRO 404/i);
    expect(text).toMatch(
      /O endereço que você tentou abrir não existe ou foi movido/i,
    );
    // A landing degradada seria a mentira: estado apresentado sem
    // consulta, com zero cidades.
    expect(text).not.toMatch(/Cidades ativas/i);
    expect(text).not.toMatch(/Nenhuma cidade disponível/i);
    expect(text).not.toMatch(/Bahia/i);
    // O fallback interno do componente não é o que renderiza:
    // o NotFoundComponent injetado é o dono do estado.
    expect(text).not.toMatch(/Estado não encontrado/i);
    expect(page.url()).toContain("/ba");

    await expect(
      page.getByRole("heading", { name: "Página não encontrada" }),
    ).toBeVisible({ timeout: 30_000 });
    await expect(
      page.getByRole("link", { name: /Voltar para o início/i }),
    ).toBeVisible({ timeout: 30_000 });
    await expect
      .poll(() => hasMainLandmark(page, "main#main-content"), {
        timeout: 30_000,
      })
      .toBe(true);
  });

  test("/zz (unknown state) settles on the same honest not-found", async ({
    page,
  }) => {
    await openPublicRoute(page, "/zz", { dismissConsent: true });

    await expect
      .poll(async () => readBodyText(page), { timeout: 120_000 })
      .toMatch(/Página não encontrada/i);
    const text = await readBodyText(page);
    expect(text).toMatch(/ERRO 404/i);
    expect(text).toMatch(
      /O endereço que você tentou abrir não existe ou foi movido/i,
    );
    // Slug desconhecido nunca vira landing com o código como
    // título nem lista de cidades inventada.
    expect(text).not.toMatch(/Cidades ativas/i);
    expect(text).not.toMatch(/Nenhuma cidade disponível/i);
    expect(text).not.toMatch(/Estado não encontrado/i);
    expect(page.url()).toContain("/zz");

    await expect(
      page.getByRole("heading", { name: "Página não encontrada" }),
    ).toBeVisible({ timeout: 30_000 });
    await expect(
      page.getByRole("heading", { name: "ZZ" }),
    ).toHaveCount(0);
    await expect(
      page.getByRole("link", { name: /Voltar para o início/i }),
    ).toBeVisible({ timeout: 30_000 });
  });
});
