import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const read = (p: string) => readFileSync(p, "utf8");

// Onda 22: duas frentes.
// (1) Licao da onda 21: trava estatica NAO prova compilacao — a onda 13
// inseriu aspas escapadas literais (name=\") em 6 paginas e ninguem
// rodou esbuild nelas por 8 ondas. Esta onda varreu com esbuild os 96
// arquivos (74 de producao + 22 de teste) do patch cumulativo das
// ondas 2-21: 96/96 compilam (resultado no relatorio). A trava abaixo
// impede o padrao exato do defeito (atributo JSX com aspa escapada) de
// voltar a qualquer arquivo de producao tocado pelas ondas de SEO.
// (2) ProfessionalLeadTrackingPage (profissionais): pagina de
// acompanhamento de um pedido de orcamento — dados do proprio usuario
// (nome do solicitante, conversa, propostas, avaliacao). Nao tinha
// Helmet nenhum e NAO vive sob o ProtectedRoute (a protecao dela e a
// sessao via useSessionContext, fora do gate da onda 15). Hoje ela nem
// e referenciada por rota (fora do indice do modulo e de qualquer
// arquivo de rotas — achado declarado no relatorio), mas se for ligada
// sem SEO herdaria o fallback indexavel da raiz com o leadId na URL.
// Correcao por construcao: OperationalSeo (noindex, nofollow FIXO) nos
// 4 retornos de topo, igual as operacionais das ondas 20/21.
describe("SEO onda 22 — varredura esbuild e lead tracking de profissionais", () => {
  it("pagina de acompanhamento do lead usa o noindex operacional fixo nos 4 retornos de topo", () => {
    const source = read(
      "src/modules/professionals/pages/ProfessionalLeadTrackingPage.tsx",
    );
    expect(source).toContain(
      'import { OperationalSeo } from "@/shared/components/seo/OperationalSeo";',
    );
    const usages = source.split("<OperationalSeo").length - 1;
    expect(usages).toBe(4);
    expect(source).toContain('<OperationalSeo title="Acompanhar orcamento" />');
  });

  it("pagina do lead nao usa o gate de lifecycle nem emite canonical", () => {
    const source = read(
      "src/modules/professionals/pages/ProfessionalLeadTrackingPage.tsx",
    );
    expect(source).not.toContain("moduleSeoRobots");
    expect(source).not.toContain("isProductModuleEnabled");
    expect(source).not.toContain('rel="canonical"');
    expect(source).not.toContain("<SEO");
  });

  it("pagina publica do profissional segue intacta no desenho das ondas 18/19", () => {
    const source = read(
      "src/modules/professionals/pages/ProfissionalPublicPage.tsx",
    );
    expect(source).toContain("moduleSeoRobots(");
    expect(source).not.toContain("OperationalSeo");
  });

  it("nenhum arquivo de producao do patch cumulativo carrega atributo com aspa escapada (defeito onda 13)", () => {
    const productionFiles = [
      "src/app/pages/AboutPage.tsx",
      "src/app/pages/ComoFuncionaPage.tsx",
      "src/app/pages/ContactPage.tsx",
      "src/app/pages/DPOContactPage.tsx",
      "src/app/pages/NotFound.tsx",
      "src/app/pages/NotificationPreferencesPage.tsx",
      "src/app/pages/OfflineSettingsPage.tsx",
      "src/app/pages/OnboardingPage.tsx",
      "src/app/pages/PrivacidadePage.tsx",
      "src/app/pages/PrivacySettingsPage.tsx",
      "src/app/pages/ProfileSettingsPage.tsx",
      "src/app/pages/ResetPasswordPage.tsx",
      "src/app/pages/StatusPage.tsx",
      "src/app/pages/TermosPage.tsx",
      "src/app/pages/TerritoryEntryPage.tsx",
      "src/app/routes/adminLazyImports.ts",
      "src/app/routes/sections/AdminRoutes.tsx",
      "src/core/business/components/seo/BusinessSEO.tsx",
      "src/core/qr/pages/QrResolverPage.tsx",
      "src/core/routing/components/ProtectedRoute.tsx",
      "src/core/routing/seo/TerritorialSEO.tsx",
      "src/core/routing/seo/buildTerritorialMetadata.ts",
      "src/core/routing/seo/generateSitemap.ts",
      "src/core/routing/seo/territorialSeoPolicy.ts",
      "src/main.tsx",
      "src/modules/admin/pages/AdminLayout.tsx",
      "src/modules/billing/pages/CheckoutCancelPage.tsx",
      "src/modules/billing/pages/CheckoutSuccessPage.tsx",
      "src/modules/billing/pages/PricingPage.tsx",
      "src/modules/billing/pages/SubscriptionManagementPage.tsx",
      "src/modules/business/education/pages/EducationDetailPage.tsx",
      "src/modules/business/education/pages/EducationExplorerPage.tsx",
      "src/modules/business/gastronomy/pages/GastronomyDetailSeo.tsx",
      "src/modules/business/gastronomy/pages/GastronomyLandingPage.tsx",
      "src/modules/business/gastronomy/pages/GastronomyPremiumDetailPage.tsx",
      "src/modules/business/pages/CriarEmpresaPage.tsx",
      "src/modules/classifieds/jobs/pages/VagaDetailPublicPage.tsx",
      "src/modules/classifieds/jobs/pages/VagasListingPage.tsx",
      "src/modules/classifieds/jobs/pages/VagasPublicLayout.tsx",
      "src/modules/classifieds/jobs/pages/VagasPublicPage.tsx",
      "src/modules/classifieds/pages/ClassificadoDetailPage.tsx",
      "src/modules/classifieds/pages/ClassificadosPage.tsx",
      "src/modules/classifieds/pages/VendedorPerfilPage.tsx",
      "src/modules/communication-territorial/pages/CommunicationAgentDashboard.tsx",
      "src/modules/communication-territorial/pages/CommunicationAgentPage.tsx",
      "src/modules/communication-territorial/pages/CommunicationChannelPage.tsx",
      "src/modules/communication-territorial/pages/CommunicationCityPage.tsx",
      "src/modules/communication-territorial/pages/CommunicationCompanyDetailsPage.tsx",
      "src/modules/communication-territorial/pages/CommunicationLandingPage.tsx",
      "src/modules/communication-territorial/pages/CommunicationRequestPage.tsx",
      "src/modules/communication-territorial/pages/CommunityCommunicationTabPage.tsx",
      "src/modules/community-events/pages/EventDetailPage.tsx",
      "src/modules/community-events/pages/EventsCalendarPage.tsx",
      "src/modules/community-events/pages/EventsListPage.tsx",
      "src/modules/community-events/pages/EventsMapPage.tsx",
      "src/modules/gamification/pages/RankingPage.tsx",
      "src/modules/guide/pages/TouristPointDetailPage.tsx",
      "src/modules/guide/pages/TouristPointsPage.tsx",
      "src/modules/mobility/components/MobilityOperationalSeo.tsx",
      "src/modules/mobility/pages/BuscandoMotoristaPage.tsx",
      "src/modules/mobility/pages/CriarMotoristaPage.tsx",
      "src/modules/mobility/pages/DriverProfilePage.tsx",
      "src/modules/mobility/pages/EmergencyContactsPage.tsx",
      "src/modules/mobility/pages/HistoricoPage.tsx",
      "src/modules/mobility/pages/MobilidadeLandingPage.tsx",
      "src/modules/mobility/pages/MotoboyPage.tsx",
      "src/modules/mobility/pages/MotoristaPage.tsx",
      "src/modules/mobility/pages/PassageiroPage.tsx",
      "src/modules/mobility/pages/TrackRidePage.tsx",
      "src/modules/professionals/pages/ProfessionalLeadTrackingPage.tsx",
      "src/modules/professionals/pages/ProfissionalPublicPage.tsx",
      "src/modules/professionals/services/pages/ServicosLandingPage.tsx",
      "src/shared/components/seo/OperationalSeo.tsx",
      "src/shared/components/seo/SEO.tsx",
      "tools/release/generate-sitemap.ts",
    ];
    for (const file of productionFiles) {
      expect(read(file), file).not.toContain('name=\\"');
    }
  });
});
