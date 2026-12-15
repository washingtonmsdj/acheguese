import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

import { moduleSeoRobots } from "@/core/routing/seo/territorialSeoPolicy";

const read = (p: string) => readFileSync(p, "utf8");

// Onda 13: standalone restantes com Helmet próprio fora do gate
// (serviços/profissionais, guia turístico, calendário/mapa de eventos,
// comunicação territorial) saíam indexáveis com módulo paused.
// GastronomyDetailSeo duplicava a regra com communityScoped — converge
// pro moduleSeoRobots preservando robots do snapshot quando ativo.
describe("SEO standalone restantes + GastronomyDetailSeo (onda 13)", () => {
  it("activeRobots só vale com módulo ativo e sem entidade noindex", () => {
    // Gastronomy ativa no portal: activeRobots vale; entidade noindex vence.
    expect(moduleSeoRobots("gastronomy", false, "index, follow")).toBe(
      "index, follow",
    );
    expect(moduleSeoRobots("gastronomy", true, "index, follow")).toBe(
      "noindex, follow",
    );
    expect(moduleSeoRobots("business", true, "index, follow")).toBe(
      "noindex, follow",
    );
    expect(moduleSeoRobots("business", false, "noindex, nofollow")).toBe(
      "noindex, nofollow",
    );
    expect(moduleSeoRobots("business")).toContain("index, follow");
    for (const m of ["touristPoints", "communication"] as const) {
      expect(moduleSeoRobots(m)).toBe("noindex, follow");
    }
  });

  it("serviços, guia e eventos calendário/mapa com gate", () => {
    expect(
      read("src/modules/professionals/services/pages/ServicosLandingPage.tsx"),
    ).toContain("moduleSeoRobots('services')");
    expect(read("src/modules/guide/pages/TouristPointsPage.tsx")).toContain(
      "moduleSeoRobots('touristPoints')",
    );
    // Detalhe soma o veredito de entidade (não-publicado = noindex mesmo
    // com o módulo ativo); a lista segue só com o gate do módulo.
    expect(
      read("src/modules/guide/pages/TouristPointDetailPage.tsx"),
    ).toContain("displayPoint.status !== 'published'");
    expect(
      read("src/modules/community-events/pages/EventsCalendarPage.tsx"),
    ).toContain("moduleSeoRobots('events')");
    expect(
      read("src/modules/community-events/pages/EventsMapPage.tsx"),
    ).toContain("moduleSeoRobots('events')");
  });

  it("comunicação territorial com gate communication", () => {
    // Onda 21: CommunicationRequestPage (formulario) e
    // CommunicationAgentDashboard (operacional logado) sairam do gate
    // para noindex, nofollow FIXO — seguem no gate so as publicas.
    for (const f of [
      "CommunicationLandingPage",
      "CommunicationCityPage",
      "CommunicationChannelPage",
      "CommunicationAgentPage",
    ]) {
      expect(
        read(`src/modules/communication-territorial/pages/${f}.tsx`),
      ).toContain("moduleSeoRobots('communication')");
    }
    // Detalhe soma veredito de entidade: canal inativo/inexistente noindex.
    expect(
      read(
        "src/modules/communication-territorial/pages/CommunicationCompanyDetailsPage.tsx",
      ),
    ).toContain(
      "moduleSeoRobots(\n    'communication',\n    !channel || channel.status !== 'active',",
    );
    for (const f of [
      "CommunicationRequestPage",
      "CommunicationAgentDashboard",
    ]) {
      const source = read(
        `src/modules/communication-territorial/pages/${f}.tsx`,
      );
      expect(source).not.toContain("moduleSeoRobots");
      expect(source).toContain(
        '<meta name="robots" content="noindex, nofollow" />',
      );
    }
    expect(
      read(
        "src/modules/communication-territorial/pages/CommunityCommunicationTabPage.tsx",
      ),
    ).toContain("moduleSeoRobots('communityCommunication')");
  });

  it("GastronomyDetailSeo converge sem duplicar regra", () => {
    const seo = read(
      "src/modules/business/gastronomy/pages/GastronomyDetailSeo.tsx",
    );
    expect(seo).toContain("moduleSeoRobots(");
    expect(seo).toContain("communityScoped,");
    expect(seo).not.toContain("isProductModuleEnabled");
    expect(seo).toContain("snapshot?.seo.shouldNoIndex");
  });

  it("carrinho/checkout premium transacional noindex", () => {
    for (const f of ["PremiumBusinessCartPage", "PremiumBusinessCheckoutPage"]) {
      expect(read(`src/modules/business/premium/pages/${f}.tsx`)).toContain(
        'name="robots" content="noindex, nofollow"',
      );
    }
  });
});
