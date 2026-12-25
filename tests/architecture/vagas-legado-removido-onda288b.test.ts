import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

// Onda 288B: a listagem legada de vagas (VagasListingPage + useVagas)
// truncava silenciosamente em limit:200 sem sinalizar parcial e nao
// tinha rota nem consumidor — o unico importador do hook era a propria
// pagina morta, alcancavel so pelos barrels, que ninguem importa. A
// lista canonica (pausada, sem flip) e a VagasPublicPage/useVagasPublic,
// com paginacao honesta desde a onda 285B. VagasFilters so era usado
// pela pagina morta. Este guard impede a cadeia legada de voltar.
const REMOVED = [
  "src/modules/classifieds/jobs/pages/VagasListingPage.tsx",
  "src/modules/classifieds/jobs/hooks/useVagas.ts",
  "src/modules/classifieds/jobs/components/VagasFilters.tsx",
] as const;

const BARRELS = [
  "src/modules/classifieds/jobs/index.ts",
  "src/modules/classifieds/jobs/hooks/index.ts",
  "src/modules/classifieds/jobs/components/index.ts",
] as const;

function walk(dir: string): string[] {
  return readdirSync(dir).flatMap((entry) => {
    const path = join(dir, entry);
    return statSync(path).isDirectory() ? walk(path) : [path];
  });
}

describe("vagas legado removido (onda 288B)", () => {
  it("pagina, hook e filtros legados nao existem", () => {
    for (const path of REMOVED) {
      expect(existsSync(path), path).toBe(false);
    }
  });

  it("barrels nao reexportam a cadeia legada", () => {
    for (const barrel of BARRELS) {
      const source = readFileSync(barrel, "utf8");
      expect(source, barrel).not.toContain("VagasListingPage");
      expect(source, barrel).not.toContain("components/VagasFilters");
      expect(source, barrel).not.toMatch(/\buseVagas\b(?!Public|Location)/);
    }
  });

  it("nenhum arquivo do modulo jobs importa o hook legado", () => {
    const offenders = walk("src/modules/classifieds/jobs")
      .filter((path) => /\.(ts|tsx)$/.test(path))
      .filter((path) =>
        /\buseVagas\b(?!Public|Location|Urgentes|Destaque)/.test(
          readFileSync(path, "utf8"),
        ),
      );
    expect(offenders).toEqual([]);
  });

  it("owner canonico pausado segue preservado, sem flip", () => {
    expect(
      existsSync("src/modules/classifieds/jobs/pages/VagasPublicPage.tsx"),
    ).toBe(true);
    expect(
      existsSync("src/modules/classifieds/jobs/hooks/useVagasPublic.ts"),
    ).toBe(true);
  });
});
