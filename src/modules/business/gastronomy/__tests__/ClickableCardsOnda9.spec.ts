import { readFileSync } from "node:fs";
import { resolve } from "node:path";

import { describe, expect, it } from "vitest";

const read = (path: string) => readFileSync(resolve(process.cwd(), path), "utf8");

const BASE = "src/modules/business/gastronomy";
const CARD = `${BASE}/components/GastronomyCard.tsx`;
const SEARCH_BAR = `${BASE}/pages/landing/components/SearchBar.tsx`;

const count = (source: string, needle: string) => source.split(needle).length - 1;

describe("travas de fonte — superfícies clicáveis com teclado (onda 9)", () => {
  it("GastronomyCard: os 3 variants navegam por Enter/Espaço no próprio card", () => {
    const source = read(CARD);
    expect(count(source, "onClick={handleCardClick}")).toBe(3);
    expect(count(source, "onKeyDown={handleCardKeyDown}")).toBe(3);
    expect(source).toContain("const handleCardKeyDown = useCallback(");
    expect(source).toContain("event.key === 'Enter' || event.key === ' '");
    expect(source).toContain("handleCardClick();");
  });

  it("GastronomyCard: role/tabIndex só viram botão quando há URL de destino", () => {
    const source = read(CARD);
    expect(count(source, "role={url ? 'button' : 'article'}")).toBe(3);
    expect(count(source, "tabIndex={url ? 0 : undefined}")).toBe(3);
    expect(source).not.toContain('role="article"');
  });

  it("GastronomyCard: teclado de elemento interno (favoritar) não navega", () => {
    const source = read(CARD);
    expect(source).toContain("if (event.target !== event.currentTarget) return;");
    expect(source).toContain("e.stopPropagation();");
  });

  it("GastronomyCard: foco de teclado visível nos 3 variants", () => {
    const source = read(CARD);
    expect(
      count(source, "focus-visible:ring-2 focus-visible:ring-primary"),
    ).toBe(3);
  });

  it("SearchBar: buscas em alta são acionáveis por teclado e têm 44px", () => {
    const source = read(SEARCH_BAR);
    expect(source).toContain('role="button"');
    expect(source).toContain("tabIndex={0}");
    expect(source).toContain("min-h-[44px]");
    expect(source).toContain("handleTrendingClick(term);");
    expect(source).toContain("aria-label={`Buscar por ${term}`}");
  });
});
