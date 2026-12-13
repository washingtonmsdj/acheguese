import { expect, test } from "@playwright/test";
import {
  expectMobilePublicSurface,
  readBodyText,
} from "./support/publicRouteAssertions";

// Onda E2E 17: rodada mobile da landing de estado /:state — a
// superfície que a onda 16 cobriu só em desktop. /ba e /zz rodam
// em 360x800 (DEFAULT_MOBILE_VIEWPORT da lane), 320x800 (largura
// crítica de overflow) e 768x1024 (fronteira tablet), no padrão
// das ondas 13/14.
//
// Contratos medidos na sonda da onda (Chromium real contra o
// preview, log e2e-onda17-run1-sonda.log): as 6 combinações
// (2 rotas x 3 viewports) assentam no MESMO não-encontrado
// honesto do desktop — H1 "Página não encontrada", selo "ERRO
// 404", cópia canônica, saída "Voltar para o início", URL
// mantida, sem redirect — e NENHUMA tem overflow horizontal
// (scrollWidth = innerWidth nas 6 medições). A casca repete o
// desktop: main#main-content presente com contagem total 2
// (casca + página), divergência de landmark registrada desde a
// onda 16 — provada aqui sem fingir unicidade. Head (robots/
// canonical) segue sendo superfície da lane de SEO e não é
// travado aqui; neste bundle o estado assentado não traz meta
// robots nem canonical em nenhuma largura (medido).
const VIEWPORTS = [
  { width: 360, height: 800 },
  { width: 320, height: 800 },
  { width: 768, height: 1024 },
] as const;

for (const viewport of VIEWPORTS) {
  const label = `${viewport.width}px`;

  test.describe(`mobile state landing (/:state at ${label})`, () => {
    test.setTimeout(300_000);

    test(`/ba em ${label} settles on the honest not-found, never a degraded landing, without overflow`, async ({
      page,
    }) => {
      await expectMobilePublicSurface(page, {
        path: "/ba",
        expectedUrlPart: "/ba",
        readyPattern: /Página não encontrada/i,
        mainSelector: "main#main-content",
        viewport,
      });

      const text = await readBodyText(page);
      expect(text).toMatch(/ERRO 404/i);
      expect(text).toMatch(
        /O endereço que você tentou abrir não existe ou foi movido/i,
      );
      // A landing degradada seria a mentira também no mobile:
      // estado apresentado sem consulta, com zero cidades.
      expect(text).not.toMatch(/Cidades ativas/i);
      expect(text).not.toMatch(/Nenhuma cidade disponível/i);
      expect(text).not.toMatch(/Bahia/i);
      expect(text).not.toMatch(/Estado não encontrado/i);
      expect(page.url()).toContain("/ba");

      await expect(
        page.getByRole("heading", { name: "Página não encontrada" }),
      ).toBeVisible({ timeout: 30_000 });
      await expect(
        page.getByRole("link", { name: /Voltar para o início/i }),
      ).toBeVisible({ timeout: 30_000 });
    });

    test(`/zz em ${label} settles on the same honest not-found without overflow`, async ({
      page,
    }) => {
      await expectMobilePublicSurface(page, {
        path: "/zz",
        expectedUrlPart: "/zz",
        readyPattern: /Página não encontrada/i,
        mainSelector: "main#main-content",
        viewport,
      });

      const text = await readBodyText(page);
      expect(text).toMatch(/ERRO 404/i);
      expect(text).toMatch(
        /O endereço que você tentou abrir não existe ou foi movido/i,
      );
      // Slug desconhecido nunca vira landing com o código como
      // título nem lista de cidades inventada, em nenhuma largura.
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
}
