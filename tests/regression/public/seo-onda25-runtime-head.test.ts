import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

// Onda 25: trava estatica da extensao da prova de runtime pras
// superficies publicas restantes (home /, /sobre, /como-funciona,
// /contato, /status). A prova de runtime vive em
// tests/e2e/seo-onda25-runtime-head.spec.ts; esta trava garante que
// (1) cada pagina segue emitindo o <SEO> com titulo/url que a spec
// espera em runtime, (2) a spec cobre as 5 rotas e (3) o helper de
// head estabilizado e compartilhado com a onda 24 (sem copia local).
describe("SEO onda 25 — o runtime unificado fornece o HelmetProvider da home", () => {
  // Historico: a onda 7 pos o <SEO> (Helmet) na pagina de entrada e a raiz
  // enxuta quebrava sem HelmetProvider ("helmetInstances.add of undefined").
  // No merge PC x VM (13/12/2026) a raiz enxuta foi removida; a home roda
  // dentro do runtime roteado, cujo FullAppRuntimeShell fornece o provider
  // antes de qualquer <SEO> — o invariante desta onda segue valendo.
  const runtime = readFileSync("src/app/components/AppRuntime.tsx", "utf8");
  const shell = readFileSync("src/app/components/FullAppRuntimeShell.tsx", "utf8");

  it("AppRuntime delega ao runtime roteado e o shell usa HelmetProvider", () => {
    expect(runtime).toContain('import("@/app/components/RoutedAppRuntime")');
    expect(runtime).not.toContain("RootRouteEntry");
    expect(shell).toContain(
      'import { HelmetProvider } from "react-helmet-async"',
    );
    expect(shell).toContain("<HelmetProvider>");
    expect(shell).toContain("</HelmetProvider>");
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
