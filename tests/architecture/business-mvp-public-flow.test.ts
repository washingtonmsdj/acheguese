import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const page = readFileSync("src/app/pages/EmpresasLandingPage.tsx", "utf8");
const detailPage = readFileSync(
  "src/app/pages/EmpresaDetailLandingPage.tsx",
  "utf8",
);
const territoryBusinessDetail = readFileSync(
  "src/modules/business/company/pages/TerritoryBusinessDetail.tsx",
  "utf8",
);
const heroSection = readFileSync(
  "src/app/features/business-landing/sections/EmpresasHeroSection.tsx",
  "utf8",
);
const categoriesSection = readFileSync(
  "src/app/features/business-landing/sections/EmpresasCategoriasSection.tsx",
  "utf8",
);
const filtersSection = readFileSync(
  "src/app/features/business-landing/sections/EmpresasFiltrosSection.tsx",
  "utf8",
);
const recommendationsSection = readFileSync(
  "src/app/features/business-landing/sections/EmpresasRecomendacoesSection.tsx",
  "utf8",
);
const listSection = readFileSync(
  "src/app/features/business-landing/sections/EmpresasListaSection.tsx",
  "utf8",
);
const categoryCard = readFileSync(
  "src/app/features/business-landing/components/cards/CategoryCard.tsx",
  "utf8",
);
const businessCard = readFileSync(
  "src/app/features/business-landing/components/cards/BusinessCard.tsx",
  "utf8",
);
const topBusinessCard = readFileSync(
  "src/app/features/business-landing/components/cards/TopBusinessCard.tsx",
  "utf8",
);
const quickFilterChip = readFileSync(
  "src/app/features/business-landing/components/filters/QuickFilterChip.tsx",
  "utf8",
);
const landingConstants = readFileSync(
  "src/app/features/business-landing/utils/landing.constants.ts",
  "utf8",
);
const constants = readFileSync(
  "src/app/features/business-landing/utils/landing.constants.ts",
  "utf8",
);
const launchScope = readFileSync("src/app/config/launchScope.ts", "utf8");
const remoteProbe = readFileSync(
  "tests/security/business-mvp-public-flow-remote-probe.sql",
  "utf8",
);

const businessLandingVisualOwners = [
  heroSection,
  categoriesSection,
  filtersSection,
  recommendationsSection,
  listSection,
  categoryCard,
  businessCard,
  topBusinessCard,
  quickFilterChip,
] as const;

const directBusinessLandingPalette =
  /\b(?:text|bg|border|ring|ring-offset)-(?:teal|cyan|emerald|slate|white|black|amber|rose)(?:[-/]|\b)/;

describe("MVP Business public flow", () => {
  it("keeps Business category visibility independent from specialized vertical lifecycle", () => {
    expect(launchScope).not.toContain("BUSINESS_CATEGORY_SURFACES");
    expect(launchScope).not.toContain("isLaunchBusinessCategoryEnabled");
    expect(constants).toContain("getAllCategories().map(");
    expect(constants).not.toContain("isLaunchBusinessCategoryEnabled");
    expect(page).not.toContain("isLaunchBusinessCategoryEnabled");
    expect(page).toContain("realBusinesses.map(normalizeRealBusinessEntry)");
  });

  it("keeps the hero map truthful when active filters return zero results", () => {
    expect(page).toContain("businesses={filteredBusinesses}");
    expect(page).not.toContain(
      "filteredBusinesses.length > 0 ? filteredBusinesses : businessesToShow",
    );
  });

  it("keeps the public hero claims conditional instead of universal", () => {
    expect(heroSection).toContain(
      "sinais de verificação quando disponíveis",
    );
    expect(heroSection).not.toContain(
      "Negocios locais verificados, recomendados por moradores e proximos de voce.",
    );
  });

  it("keeps the active Business landing on the territorial visual SSOT", () => {
    expect(heroSection).toContain("bg-territory-image-overlay");
    expect(heroSection).toContain("text-territory-on-image");
    expect(heroSection).toContain("text-territory-action-on-image");
    expect(categoryCard).toContain("category.iconColor");
    expect(categoryCard).toContain("category.bg");
    expect(quickFilterChip).toContain("bg-territory-success");
    expect(businessCard).toContain("text-territory-success");
    expect(businessCard).toContain("text-territory-error");
    expect(topBusinessCard).toContain("text-territory-info");
    expect(listSection).toContain("border-territory-error/30");

    for (const owner of businessLandingVisualOwners) {
      expect(owner).not.toMatch(/#[0-9a-fA-F]{3,8}\b/);
      expect(owner).not.toMatch(/\brgba?\s*\(/);
      expect(owner).not.toMatch(directBusinessLandingPalette);
    }
  });

  it("keeps Business landing copy normalized in pt-BR", () => {
    expect(filtersSection).toContain("Mais úteis no bairro");
    expect(filtersSection).toContain("Mais próximas");
    expect(filtersSection).toContain("filtros rápidos");
    expect(listSection).toContain("Lista pública com negócios ativos, recomendados e próximos do território.");
    expect(landingConstants).toContain("Recomendações reais de moradores do bairro.");
    expect(landingConstants).toContain("Avaliações públicas e transparentes.");
    expect(landingConstants).toContain("Negócios que apoiam a comunidade.");
    expect(landingConstants).toContain('label: "Território ativo"');
    expect(landingConstants).toContain('label: "Leitura pública"');
  });

  it("keeps standalone Business SEO inside active discovery capabilities", () => {
    expect(page).not.toContain("recomendacoes da comunidade");
    expect(page).toContain("comercios por territorio");
    expect(page).toContain("explore Busca, Mapa e Perto de mim");
  });

  it("keeps personal proximity owned by Perto de mim", () => {
    expect(filtersSection).toContain('value: "distance", label: "Mais próximas"');
    expect(filtersSection).toContain(
      'SORT_OPTIONS.filter(\n  (option) => option.value !== "distance",',
    );
    expect(filtersSection).not.toContain('<SelectItem value="distance"');
    expect(page).not.toContain('["distance", "Mais proximas"]');
    expect(page).not.toContain("useSpatialSearchHybrid");
    expect(page).not.toContain("useRobustGeolocation");
    expect(page).toContain("const nearbyHref = moduleUrls.nearby");
    expect(page).toContain('secondaryLabel="Perto de mim"');
  });

  it("labels category-similar businesses as related, not geographically near", () => {
    expect(detailPage).toContain("BusinessService.getSimilarBusinesses(");
    expect(detailPage).toContain("setNearbyBusinesses(mapped)");
    expect(detailPage).toContain("nearbyBusinesses={displayNearbyBusinesses}");
    expect(territoryBusinessDetail).toContain("Empresas relacionadas");
    expect(territoryBusinessDetail).not.toContain("Empresas proximas");
  });

  it("does not offer route or contact actions without a real target", () => {
    expect(detailPage).toContain(
      "const physicalRouteCoordinates = getPhysicalBusinessCoordinates(business)",
    );
    expect(detailPage).toContain("const physicalAddressTarget =");
    expect(detailPage).toContain("institutional.addressText?.trim()");
    expect(detailPage).toContain("business.business_address?.trim()");
    expect(detailPage).toContain("business.address?.street?.trim()");
    expect(detailPage).toContain("const routeDestination = physicalRouteCoordinates");
    expect(detailPage).not.toContain('institutional.addressText || business.name');
    expect(detailPage).not.toContain('const addr = institutional.addressText || business.name');
    expect(territoryBusinessDetail).toContain("onRoute?: () => void;");
    expect(territoryBusinessDetail).toContain("{onRoute ? (");
    expect(territoryBusinessDetail).toContain('className="bd-route-button"');
    expect(territoryBusinessDetail).toContain("const phone = institutional.phone || business.phone");
    expect(territoryBusinessDetail).toContain("const phoneHref = buildTelUrl(phone);");
    expect(territoryBusinessDetail).toContain("const whatsappHref = buildWhatsAppUrl(whatsapp);");
    // Um botão principal só: contato real, entrar para ver, ou mensagem.
    expect(territoryBusinessDetail).toContain("if (whatsappHref) {");
    expect(territoryBusinessDetail).toContain("} else if (onMessage) {");
    expect(territoryBusinessDetail).toContain(
      "const contactNeedsLogin = !isAuthenticated && !phoneHref && !whatsappHref;",
    );
    expect(territoryBusinessDetail).toContain('<SafeLink className="bd-phone" href={phoneHref}>');
    expect(territoryBusinessDetail).toContain(
      '<SafeLink className="bd-order-button" href={whatsappHref} target="_blank">',
    );
    expect(territoryBusinessDetail).not.toContain("window.open(whatsappHref");
    expect(territoryBusinessDetail).not.toContain('<a href={whatsappHref}');
  });

  it("does not render an inert review action on the public Business detail", () => {
    // Nota só aparece quando existe avaliação de verdade.
    expect(territoryBusinessDetail).toContain(
      "const hasReviews = reviewCount > 0 && rating > 0;",
    );
    expect(territoryBusinessDetail).not.toContain(
      '<button type="button">Avaliar</button>',
    );
  });

  it("keeps Business CTAs inside the active MVP module set", () => {
    expect(page).not.toContain('"/recomendacoes/nova"');
    expect(page).not.toContain('secondaryLabel="Indicar negocio"');
  });

  it("keeps the public detail on the Business Hours authority", () => {
    expect(detailPage).toContain("BusinessHoursService.getStatus(");
    expect(detailPage).toContain("BusinessHoursService.getOperationConfig(");
    expect(detailPage).not.toContain("currentMinutes");
    expect(detailPage).not.toContain("openMinutes");
    expect(detailPage).not.toContain("closeMinutes");
    expect(detailPage).not.toContain('today.open.split(\":\")');
    expect(detailPage).not.toContain('today.close.split(\":\")');
  });

  it("uses the public snapshot only as a status presentation fallback", () => {
    expect(detailPage).toContain("resolvePublicOpenStatus({");
    expect(detailPage).toContain(
      "base: snapshot?.institutional.openStatus",
    );
  });

  it("keeps a rollback-only real-data proof for list to canonical detail", () => {
    expect(remoteProbe).toContain("BEGIN;");
    expect(remoteProbe).toContain("ROLLBACK;");
    expect(remoteProbe).toContain("public.public_business_search");
    expect(remoteProbe).toContain("complexo-do-nordeste-de-amaralina");
    expect(remoteProbe).not.toContain("COALESCE(b.category, '') <> 'educacao'");
    expect(remoteProbe).toContain("public.get_public_business_snapshot_by_slug(");
    expect(remoteProbe).toContain("'{identity,businessId}'");
    expect(remoteProbe).toContain("'{seo,canonical}'");
    expect(remoteProbe).toContain("MVP_BUSINESS_PUBLIC_FLOW_OK");
  });
});
