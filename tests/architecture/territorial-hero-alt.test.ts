import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const ROOT = process.cwd();
const read = (relativePath: string) =>
  fs.readFileSync(path.join(ROOT, relativePath), "utf8");

describe("alt do hero territorial", () => {
  it("trata a foto de fundo como decorativa, sem inventar descricao do territorio", () => {
    const hero = read(
      "src/app/components/territorial/TerritorialModuleHero.tsx",
    );

    // O nome acessivel da secao e o h1; a imagem fica atras do overlay e
    // pode ser o fallback generico ou uma foto compartilhada entre slugs
    // do manifesto, entao nao pode afirmar vista/moradores do territorio.
    expect(hero).toContain('aria-labelledby="territorial-module-hero-title"');
    expect(hero).toContain('alt=""');
    expect(hero).toContain('aria-hidden="true"');
    expect(hero).not.toContain("Vista e moradores");
    expect(hero).not.toMatch(/alt=\{`[^`]*\$\{territory\}/);
  });

  it("mantem o fallback generico fora da promessa de foto do territorio", () => {
    const portal = read("src/app/pages/TerritoryPortalPage.tsx");

    expect(portal).toContain("getTerritoryHeroImage(heroSlug)");
    expect(portal).toContain(
      'territoryHero?.src ?? "/images/home/achegue-se-community-hero-v1.webp"',
    );
    expect(portal).not.toContain("Vista e moradores");
  });

  it("mantem o hero territorial de CriarEmpresa tambem decorativo", () => {
    const page = read("src/modules/business/pages/CriarEmpresaPage.tsx");

    expect(page).toContain('className="bcr-hero__territory-image"');
    expect(page).toContain('aria-hidden="true"');
    expect(page).not.toContain("Vista e moradores");
  });
});
