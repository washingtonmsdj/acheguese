import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

// Guarda SSOT (onda 20, Gastronomia C): a listagem por categoria
// (restaurantes inclusive) tinha a 6a implementacao local de "aberto
// agora" — comparacao de strings so do dia corrente, sem overnight
// (18:00-02:00 nunca aberto), abre == fecha aberto no minuto e
// horario ausente/malformado afirmado "Fechado". A regra e unica em
// openingHoursHelpers (ondas 14-18); a pagina so consome o tri-estado.
const currentDir = resolve(fileURLToPath(import.meta.url), "..");
const repoRoot = resolve(currentDir, "../../../../..");

describe("CategoryBusinessPage open status SSOT", () => {
  it("delegates to resolveOpenNow instead of reimplementing the rule", () => {
    const source = readFileSync(
      resolve(repoRoot, "src/core/business/pages/CategoryBusinessPage.tsx"),
      "utf8",
    );

    expect(source).toContain("resolveOpenNow");
    expect(source).toContain(
      "@/core/business/utils/openingHoursHelpers",
    );
    expect(source).not.toContain("function isBusinessOpenNow");
    expect(source).not.toContain("currentTime >= entry.open");
  });

  it("keeps the dead company copy of the rule removed", () => {
    const source = readFileSync(
      resolve(
        repoRoot,
        "src/modules/business/company/utils/businessHelpers.ts",
      ),
      "utf8",
    );

    expect(source).not.toContain("function isCurrentlyOpen");
    expect(source).not.toContain("getDay()");
  });
});
