import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const ROOT = process.cwd();
const read = (relativePath: string) =>
  fs.readFileSync(path.join(ROOT, relativePath), "utf8");

describe("classificados: filtro só doações (UI)", () => {
  it("chip acessível na superfície viva de filtro, contando como ativo", () => {
    // ClassificadoFilters.tsx era órfão (sem importador) e foi aposentado
    // na onda 284B lote 5; a superfície viva é a SearchBar.
    for (const file of [
      "src/modules/classifieds/components/filters/SearchBar.tsx",
    ]) {
      const source = read(file);
      expect(source).toContain("Só doações");
      expect(source).toContain('aria-label="Mostrar só doações gratuitas"');
      expect(source).toContain("aria-pressed={");
      expect(source).toContain("min-h-11");
      expect(source).toContain("onlyDonations ? 1 : 0");
    }
  });

  it("estado explícito, exclusão mútua com faixa de preço e limpar reseta", () => {
    const page = read("src/modules/classifieds/hooks/useClassificadosPage.ts");
    expect(page).toContain("onlyDonations: false");
    expect(page).toContain("onlyDonations: filters.onlyDonations || undefined");
    // Ligar doações limpa a faixa; informar preço desliga doações.
    expect(page).toContain('priceMin: v ? "" : f.priceMin');
    expect(page).toContain('priceMax: v ? "" : f.priceMax');
    expect(page).toContain("onlyDonations: v ? false : f.onlyDonations");
    // Limpar filtros volta ao DEFAULT_FILTERS (onlyDonations: false).
    expect(page).toContain("setFilters(DEFAULT_FILTERS)");
  });

  it("core aplica só preço 0, sem trazer sob consulta", () => {
    const core = read("src/core/classifieds/hooks/useClassificados.ts");
    expect(core).toContain("matchesClassifiedDonation(item.price, true)");
    const filters = read(
      "src/core/classifieds/services/classifieds.filters.ts",
    );
    expect(filters).toContain("return price === 0");
  });
});
