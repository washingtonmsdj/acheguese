import { test } from "@playwright/test";
import { FALLBACK_TITLE, expectOwnHead } from "./seo-runtime-head-helper";

// Onda 25: extensao da prova de RUNTIME da onda 24 pras demais
// superficies publicas ativas do MVP — home territorial (/), /sobre,
// /como-funciona, /contato e /status — no mesmo preview, reusando o
// helper de head estabilizado (seo-runtime-head-helper.ts).
// Titulos esperados vem do <SEO> de cada pagina no fonte:
//   /              -> TerritoryEntryPage usa <SEO url="/" /> sem title:
//                     o titulo da home E o titulo padrao da marca
//                     ("Achegue-se - Comunidade hiperlocal"), com
//                     canonical "/" — por isso allowDefaultTitle.
//   /sobre         -> "Sobre"                => "Sobre | Achegue-se"
//   /como-funciona -> "Como funciona"        => "Como funciona | Achegue-se"
//   /contato       -> "Entre em contato"     => "Entre em contato | Achegue-se"
//   /status        -> "Status da plataforma" => "Status da plataforma | Achegue-se"

test.describe("SEO onda 25 — head proprio em runtime: home e institucionais", () => {
  test.setTimeout(300_000);

  test("home / emite o titulo padrao da marca e canonical /", async ({ page }) => {
    await expectOwnHead(page, "/", FALLBACK_TITLE, "/", {
      allowDefaultTitle: true,
      logPrefix: "onda25",
    });
  });

  test("/sobre emite titulo Sobre e canonical /sobre", async ({ page }) => {
    await expectOwnHead(page, "/sobre", "Sobre | Achegue-se", "/sobre", {
      logPrefix: "onda25",
    });
  });

  test("/como-funciona emite titulo Como funciona e canonical proprio", async ({ page }) => {
    await expectOwnHead(
      page,
      "/como-funciona",
      "Como funciona | Achegue-se",
      "/como-funciona",
      { logPrefix: "onda25" },
    );
  });

  test("/contato emite titulo Entre em contato e canonical /contato", async ({ page }) => {
    await expectOwnHead(
      page,
      "/contato",
      "Entre em contato | Achegue-se",
      "/contato",
      { logPrefix: "onda25" },
    );
  });

  test("/status emite titulo Status da plataforma e canonical /status", async ({ page }) => {
    await expectOwnHead(
      page,
      "/status",
      "Status da plataforma | Achegue-se",
      "/status",
      { logPrefix: "onda25" },
    );
  });
});
