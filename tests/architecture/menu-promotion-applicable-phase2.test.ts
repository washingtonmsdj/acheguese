import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

// Fase 2 de applicable_items: juncao + scope sao a verdade no app.
// O array applicable_items e cache sincronizado por trigger (fase 1)
// e nenhum caminho do app pode voltar a ler/escrever o conjunto por
// ele, senao "todos" e "nenhum" voltam a se confundir.
const reader = readFileSync(
  "src/core/business/services/menu.queries.ts",
  "utf8",
);
const writer = readFileSync(
  "src/core/business/services/MenuPromotionService.ts",
  "utf8",
).replace(/\/\*[\s\S]*?\*\//g, "");

describe("menu promotion applicable_items fase 2", () => {
  it("leitura publica embute a juncao e mapeia scope", () => {
    expect(reader).toContain("menu_promotion_items(menu_item_id)");
    expect(reader).toContain("applicable_scope");
    expect(reader).toContain("mapMenuPromotionRow");
  });

  it("writer grava na juncao e nunca no array-cache", () => {
    expect(writer).toContain('"menu_promotion_items"');
    expect(writer).toContain("planApplicableItemsSync");
    // applicable_items so aparece como entrada do juiz/plano, nunca
    // como coluna gravada em insert/update de menu_promotions.
    expect(writer).not.toMatch(/applicable_items:(?!\s*_items)/);
  });
});
