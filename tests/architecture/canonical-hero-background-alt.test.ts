import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const ROOT = process.cwd();
const hero = fs.readFileSync(
  path.join(ROOT, "src/shared/components/hero/CanonicalHero.tsx"),
  "utf8",
);

describe("CanonicalHero background image alt", () => {
  it("treats the background image as decorative", () => {
    // Foto genérica do módulo sob overlay/gradientes: módulo e
    // território já são anunciados pelas pills e pelo h1.
    expect(hero).toContain('<div className="absolute inset-0" aria-hidden="true">');
    expect(hero).toContain('alt=""');
  });

  it("never derives the background alt from module or territory", () => {
    // O alt antigo ("Módulo — Território") duplicava pills/h1 e
    // afirmava uma foto do território que a imagem não mostra.
    expect(hero).not.toContain("alt={`${moduleName}");
    expect(hero).not.toMatch(/alt=\{[^}]*displayTerritory[^}]*\}/);
    expect(hero).not.toMatch(/alt=\{[^}]*territoryName[^}]*\}/);
  });

  it("keeps module and territory announced as real text", () => {
    // Esvaziar o alt só é correto porque a informação segue no
    // conteúdo: pills de território/módulo acima do título.
    expect(hero).toContain("{displayTerritory}");
    expect(hero).toContain("{moduleName}");
  });

  it("documents the decorative contract on the prop", () => {
    expect(hero).toContain("decorativa por contrato");
  });
});
