/**
 * Onda 12 — autocomplete de rua da residência: guarda de fonte.
 *
 * A auditoria confirmou que o padrão `cancelled` + cleanup já impede
 * resposta velha de sobrescrever as sugestões (equivalente ao portão).
 * O defeito real era o status: apagar a rua com uma busca em voo
 * cancelava a resposta que encerraria o loading e o ramo inválido não
 * resetava o status — "Buscando ruas..." ficava preso na tela.
 * Estas travas garantem que o ramo inválido limpa sugestões E volta
 * o status pra idle, e que o padrão `cancelled` não regride.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const source = readFileSync(
  join(process.cwd(), "src/core/residence/hooks/useResidenceManager.ts"),
  "utf8",
);

describe("useResidenceManager — autocomplete de rua (onda 12)", () => {
  it("ramo inválido limpa as sugestões e reseta o status pra idle", () => {
    const invalidBranch = source.slice(
      source.indexOf("query.length < 4"),
      source.indexOf("let cancelled = false"),
    );
    expect(invalidBranch).toContain("setStreetSuggestions([])");
    expect(invalidBranch).toContain('setStreetLookupStatus("idle")');
  });

  it("resposta em voo segue protegida pelo padrão cancelled + cleanup", () => {
    expect(source).toContain("let cancelled = false");
    expect(source).toContain("if (!cancelled)");
    expect(source).toContain("cancelled = true");
    expect(source).toContain("clearTimeout(timer)");
  });

  it("autocomplete de menções do Q&A usa o portão compartilhado", () => {
    const detail = readFileSync(
      join(
        process.cwd(),
        "src/core/community-recommendations/hooks/useRecomendacaoDetail.ts",
      ),
      "utf8",
    );
    expect(detail).toContain("createSearchRequestGate");
    expect(detail).toContain("mentionGateRef.current.begin()");
    expect(detail).toContain("mentionGateRef.current.isCurrent(token)");
    // selecionar e encurtar o termo invalidam a busca em voo
    const invalidations =
      detail.match(/mentionGateRef\.current\.invalidate\(\)/g) ?? [];
    expect(invalidations.length).toBeGreaterThanOrEqual(3);
  });
});
