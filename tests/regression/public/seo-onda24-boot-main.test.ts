import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

// Onda 24: a prova de runtime no preview achou um defeito que nenhuma
// trava estatica das ondas 2-23 pegava — a onda 7 removeu do main.tsx o
// bloco do canonical de boot e, junto, a DEFINICAO de isPublicRootAtBoot,
// que segue usada 3x no mesmo arquivo. O bundle compilava (esbuild nao
// acusa identificador indefinido) mas o app quebrava na inicializacao de
// TODAS as rotas com "ReferenceError: isPublicRootAtBoot is not defined"
// e caia na tela "Nao foi possivel iniciar o Achegue-se".
// Esta trava impede a regressao: a definicao existe, vem antes do
// primeiro uso e o canonical estatico removido na onda 7 nao volta.
describe("SEO onda 24 — boot do main.tsx nao referencia variavel removida", () => {
  const source = readFileSync("src/main.tsx", "utf8");

  it("isPublicRootAtBoot e definido antes do primeiro uso", () => {
    const definition = source.indexOf(
      'const isPublicRootAtBoot = window.location.pathname === "/";',
    );
    expect(definition).toBeGreaterThan(-1);
    const firstUse = source.indexOf("if (isPublicRootAtBoot)");
    expect(firstUse).toBeGreaterThan(definition);
  });

  it("nenhum canonical volta a ser injetado no boot (onda 7)", () => {
    expect(source).not.toContain("publicRootCanonical");
    expect(source).not.toContain('canonical.rel = "canonical"');
    expect(source).not.toContain('rel = "canonical"');
  });
});

// A mesma prova de runtime mostrou que a pagina interna de Perto de Mim
// (core/nearby) emitia um <Helmet> proprio com titulo/descricao — sem
// canonical — que vencia o titulo do SEO do wrapper da rota (onda 23) e
// deixava /perto-de-mim com duas fontes de verdade pro <head>. O wrapper
// e o unico consumidor da pagina interna e e o dono do head.
describe("SEO onda 24 — Perto de Mim com uma so fonte de verdade pro head", () => {
  const nearby = readFileSync("src/core/nearby/pages/NearbyPage.tsx", "utf8");

  it("pagina interna nao emite Helmet proprio", () => {
    expect(nearby).not.toContain("<Helmet>");
    expect(nearby).not.toContain("react-helmet-async");
  });

  it("wrapper da rota segue dono do SEO de Perto de mim", () => {
    const wrapper = readFileSync("src/app/pages/NearbyPage.tsx", "utf8");
    expect(wrapper).toContain('title="Perto de mim"');
    expect(wrapper).toContain(
      "url={buildAppModulePath(APP_MODULE_SLUGS.nearby)}",
    );
  });
});
