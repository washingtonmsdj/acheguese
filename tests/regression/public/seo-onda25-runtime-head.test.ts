import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

// Onda 25: trava estatica da extensao da prova de runtime pras
// superficies publicas restantes (home /, /sobre, /como-funciona,
// /contato, /status). A prova de runtime vive em
// tests/e2e/seo-onda25-runtime-head.spec.ts; esta trava garante que
// (1) cada pagina segue emitindo o <SEO> com titulo/url que a spec
// espera em runtime, (2) a spec cobre as 5 rotas e (3) o helper de
// head estabilizado e compartilhado com a onda 24 (sem copia local).
describe("SEO onda 25 — institucionais com SEO proprio no fonte", () => {
  it("home usa <SEO url=\"/\" /> sem title (titulo padrao da marca por desenho)", () => {
    const home = readFileSync("src/app/pages/TerritoryEntryPage.tsx", "utf8");
    expect(home).toContain('<SEO url="/" />');
  });

  it("/sobre emite title Sobre e url /sobre", () => {
    const page = readFileSync("src/app/pages/AboutPage.tsx", "utf8");
    expect(page).toContain('title="Sobre"');
    expect(page).toContain('url="/sobre"');
  });

  it("/como-funciona emite title Como funciona e url /como-funciona", () => {
    const page = readFileSync("src/app/pages/ComoFuncionaPage.tsx", "utf8");
    expect(page).toContain('title="Como funciona"');
    expect(page).toContain('url="/como-funciona"');
  });

  it("/contato emite title Entre em contato e url /contato", () => {
    const page = readFileSync("src/app/pages/ContactPage.tsx", "utf8");
    expect(page).toContain('title="Entre em contato"');
    expect(page).toContain('url="/contato"');
  });

  it("/status emite title Status da plataforma e url /status", () => {
    const page = readFileSync("src/app/pages/StatusPage.tsx", "utf8");
    expect(page).toContain('title="Status da plataforma"');
    expect(page).toContain('url="/status"');
  });
});

describe("SEO onda 25 — raiz enxuta fornece o HelmetProvider da home", () => {
  // A prova de runtime desta onda achou: a home (/) caia na tela de
  // erro de boot. A onda 7 pos o <SEO> (Helmet) na TerritoryEntryPage,
  // mas a raiz enxuta (LeanPublicRootRuntime) renderiza a entrada sem
  // HelmetProvider — o Helmet quebra com "helmetInstances.add of
  // undefined". O runtime completo ja tinha o provider
  // (FullAppRuntimeShell); a raiz enxuta precisa ter tambem.
  const runtime = readFileSync("src/app/components/AppRuntime.tsx", "utf8");

  it("AppRuntime importa e usa HelmetProvider na raiz enxuta", () => {
    expect(runtime).toContain(
      'import { HelmetProvider } from "react-helmet-async";',
    );
    const provider = runtime.indexOf("<HelmetProvider>");
    const entry = runtime.indexOf("<RootRouteEntry />");
    expect(provider).toBeGreaterThan(-1);
    expect(entry).toBeGreaterThan(provider);
    expect(runtime).toContain("</HelmetProvider>");
  });
});

describe("SEO onda 25 — spec de runtime cobre as 5 rotas reusando o helper", () => {
  const spec = readFileSync(
    "tests/e2e/seo-onda25-runtime-head.spec.ts",
    "utf8",
  );

  it("spec importa o helper compartilhado", () => {
    expect(spec).toContain('from "./seo-runtime-head-helper"');
  });

  it("spec cobre /, /sobre, /como-funciona, /contato e /status", () => {
    for (const route of [
      '"/"',
      '"/sobre"',
      '"/como-funciona"',
      '"/contato"',
      '"/status"',
    ]) {
      expect(spec).toContain(route);
    }
  });

  it("spec da onda 24 usa o mesmo helper (sem definicao local duplicada)", () => {
    const spec24 = readFileSync(
      "tests/e2e/seo-onda24-runtime-head.spec.ts",
      "utf8",
    );
    expect(spec24).toContain('from "./seo-runtime-head-helper"');
    expect(spec24).not.toContain("async function expectOwnHead");
    expect(spec24).not.toContain("async function readHead");
  });
});
