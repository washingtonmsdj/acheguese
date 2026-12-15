import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

/**
 * As classes `prose*` só existem se o plugin @tailwindcss/typography
 * estiver registrado em tailwind.config.ts. Sem o plugin elas são
 * no-op silencioso: o markup promete tipografia de conteúdo rico que
 * nunca é gerada (foi o estado até 2026-12-14, com 3 usos mortos).
 *
 * Regra: ou nenhum uso de `prose` em src/, ou o plugin registrado.
 * Ativar o plugin é decisão visual (cores padrão do plugin não são os
 * tokens do tema e dark mode exige `prose-invert`), não remendo.
 */
const PROSE_CLASS = /(?<![\w-])prose(?:-[a-z0-9]+)?(?![\w-])/;

function listSourceFiles(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return listSourceFiles(path);
    return /\.(ts|tsx)$/.test(entry.name) ? [path] : [];
  });
}

describe("prose typography boundary", () => {
  it("prose classes só existem com o plugin typography registrado", () => {
    const offenders = listSourceFiles("src").filter((file) =>
      PROSE_CLASS.test(readFileSync(file, "utf8")),
    );
    const config = readFileSync("tailwind.config.ts", "utf8");
    const pluginRegistered = config.includes("@tailwindcss/typography");

    if (!pluginRegistered) {
      expect(
        offenders,
        "classes prose sem plugin registrado são no-op; remova os usos ou registre o plugin",
      ).toEqual([]);
    }
  });
});
