import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const PUBLIC_SEARCH_PAGES = [
  "src/modules/guide/pages/TouristPointsPage.tsx",
  "src/modules/professionals/services/pages/ServicosLandingPage.tsx",
] as const;

describe("public launch CTA hygiene", () => {
  it("does not ship no-op click handlers on public search surfaces", () => {
    for (const path of PUBLIC_SEARCH_PAGES) {
      const source = readFileSync(path, "utf8");
      expect(source, path).not.toContain("onClick: () => {}");
      expect(source, path).toContain("onSubmit: handleHeroSearch");
      expect(source, path).toContain("onClick: handleHeroSearch");
      expect(source, path).toContain("resultsSectionRef");
    }
  });



  it("does not expose placeholder nearby capability in public tourist detail", () => {
    const detail = readFileSync(
      "src/modules/guide/pages/TouristPointDetailPage.tsx",
      "utf8",
    );
    const emptyState = readFileSync(
      "src/modules/guide/components/TouristPointEmptyState.tsx",
      "utf8",
    );

    expect(detail).not.toContain("NearbyPlacesBlock");
    expect(emptyState).not.toContain("serão exibidos aqui em breve");
    expect(emptyState).toContain("Ainda não há pontos turísticos publicados");
  });

  it("does not advertise an unavailable tourist-point suggestion action", () => {
    const page = readFileSync(
      "src/modules/guide/pages/TouristPointsPage.tsx",
      "utf8",
    );

    expect(page).not.toContain("Sugerir Ponto Turístico");
    expect(page).not.toContain('MODE: AO REDOR');
    expect(page).not.toContain('Camada "Ao redor"');
    expect(page).not.toContain("switchViewMode");
  });
});
