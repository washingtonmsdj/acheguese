import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const read = (p: string) => readFileSync(p, "utf8");

// Onda 21: mesmo buraco da onda 20 (superficie operacional sem noindex
// fixo) nos demais modulos pausados:
// (1) Billing nao emitia Helmet/robots em NENHUMA pagina — retorno de
// checkout (sucesso/cancelamento), gestao da propria assinatura e a
// pagina publica de planos herdavam o fallback indexavel da raiz.
// Retorno de checkout e gestao da assinatura sao transacionais/logados:
// noindex, nofollow FIXO via OperationalSeo compartilhado. Planos e
// landing publica: gate do modulo (moduleSeoRobots "billing").
// (2) Gamificacao: RankingPage sem SEO nenhum, com o modulo pausado e
// as projecoes sem dados certificados — gate do modulo, sem canonical
// inventado (a pagina nao tem rota publica real registrada).
// (3) Comunicacao territorial standalone: as paginas publicas usam o
// gate corretamente, mas o Dashboard do agente (rascunhos, equipe,
// agenda, analytics dos proprios canais) usava o mesmo gate — na
// ativacao viraria index, follow. Dashboard e o formulario de
// solicitacao de canal ganham noindex, nofollow fixo (precedente da
// onda 14: CriarEmpresaPage); o estado nao-encontrado do portal do
// agente tambem. As publicas (landing, cidade, canal, empresa, portal
// do agente, aba da comunidade) seguem no gate.
describe("SEO onda 21 — operacionais de billing, gamificacao e comunicacao", () => {
  it("OperationalSeo compartilhado emite noindex, nofollow fixo via Helmet", () => {
    const component = read("src/shared/components/seo/OperationalSeo.tsx");
    expect(component).toContain("react-helmet-async");
    expect(component).toContain(
      '<meta name="robots" content="noindex, nofollow" />',
    );
    expect(component).not.toContain("moduleSeoRobots");
    expect(component).not.toContain("isProductModuleEnabled");
  });

  it("retornos de checkout do billing usam o noindex operacional fixo", () => {
    for (const page of [
      "src/modules/billing/pages/CheckoutSuccessPage.tsx",
      "src/modules/billing/pages/CheckoutCancelPage.tsx",
    ]) {
      const source = read(page);
      expect(source).toContain("<OperationalSeo");
      expect(source).not.toContain("moduleSeoRobots");
    }
  });

  it("gestao da assinatura usa o noindex operacional nos dois retornos de topo", () => {
    const source = read(
      "src/modules/billing/pages/SubscriptionManagementPage.tsx",
    );
    const usages = source.split("<OperationalSeo").length - 1;
    expect(usages).toBeGreaterThanOrEqual(2);
    expect(source).not.toContain("moduleSeoRobots");
  });

  it("pagina publica de planos usa o gate do modulo billing (nao o noindex fixo)", () => {
    const source = read("src/modules/billing/pages/PricingPage.tsx");
    expect(source).toContain('moduleSeoRobots("billing")');
    expect(source).toContain("BILLING_PATHS.pricing");
    expect(source).not.toContain("OperationalSeo");
    const usages = source.split("{pricingSeo}").length - 1;
    expect(usages).toBeGreaterThanOrEqual(2);
  });

  it("RankingPage da gamificacao usa o gate do modulo e nao inventa canonical", () => {
    const source = read("src/modules/gamification/pages/RankingPage.tsx");
    expect(source).toContain('moduleSeoRobots("gamification")');
    expect(source).not.toContain("OperationalSeo");
    expect(source).not.toContain('rel="canonical"');
    expect(source).not.toContain("url=");
  });

  it("dashboard do agente de comunicacao tem noindex, nofollow fixo (sem gate)", () => {
    const source = read(
      "src/modules/communication-territorial/pages/CommunicationAgentDashboard.tsx",
    );
    expect(source).toContain('<meta name="robots" content="noindex, nofollow" />');
    expect(source).not.toContain("moduleSeoRobots");
  });

  it("formulario de solicitacao de canal tem noindex fixo e perdeu o canonical", () => {
    const source = read(
      "src/modules/communication-territorial/pages/CommunicationRequestPage.tsx",
    );
    expect(source).toContain('<meta name="robots" content="noindex, nofollow" />');
    expect(source).not.toContain("moduleSeoRobots");
    expect(source).not.toContain('rel="canonical"');
  });

  it("portal do agente: publico segue o gate; nao-encontrado e noindex fixo", () => {
    const source = read(
      "src/modules/communication-territorial/pages/CommunicationAgentPage.tsx",
    );
    expect(source).toContain("moduleSeoRobots('communication')");
    expect(source).toContain('<meta name="robots" content="noindex, nofollow" />');
  });

  it("superficies publicas da comunicacao seguem no gate do modulo (sem noindex fixo novo)", () => {
    for (const page of [
      "src/modules/communication-territorial/pages/CommunicationLandingPage.tsx",
      "src/modules/communication-territorial/pages/CommunicationCityPage.tsx",
      "src/modules/communication-territorial/pages/CommunicationChannelPage.tsx",
      "src/modules/communication-territorial/pages/CommunicationCompanyDetailsPage.tsx",
      "src/modules/communication-territorial/pages/CommunityCommunicationTabPage.tsx",
    ]) {
      const source = read(page);
      expect(source).toContain("moduleSeoRobots(");
      expect(source).not.toContain("OperationalSeo");
    }
  });

  it("nenhuma pagina de comunicacao carrega aspas escapadas literais no JSX (defeito da onda 13)", () => {
    // A onda 13 inseriu a linha de robots com aspas escapadas (name=\")
    // em 6 paginas — JSX invalido que o esbuild rejeita; as travas
    // estaticas da epoca casavam a substring e nao viram. Corrigido na
    // raiz na onda 21 e travado aqui: nenhuma pagina do modulo pode
    // conter a sequencia literal de aspa escapada.
    for (const page of [
      "src/modules/communication-territorial/pages/CommunicationAgentDashboard.tsx",
      "src/modules/communication-territorial/pages/CommunicationAgentPage.tsx",
      "src/modules/communication-territorial/pages/CommunicationChannelPage.tsx",
      "src/modules/communication-territorial/pages/CommunicationCityPage.tsx",
      "src/modules/communication-territorial/pages/CommunicationCompanyDetailsPage.tsx",
      "src/modules/communication-territorial/pages/CommunicationLandingPage.tsx",
      "src/modules/communication-territorial/pages/CommunicationRequestPage.tsx",
      "src/modules/communication-territorial/pages/CommunityCommunicationTabPage.tsx",
    ]) {
      expect(read(page)).not.toContain('\\"');
    }
  });

  it("superficies ja cobertas por construcao nao foram tocadas (conta/admin/mensagens)", () => {
    // Conta e mensagens vivem sob o ProtectedRoute (onda 15); paginas de
    // admin sob o AdminLayout (onda 16). A onda 21 nao duplica o gate.
    const protectedRoute = read(
      "src/core/routing/components/ProtectedRoute.tsx",
    );
    expect(protectedRoute).toContain("noindex, nofollow");
    const adminLayout = read("src/modules/admin/pages/AdminLayout.tsx");
    expect(adminLayout).toContain("adminNoIndex");
  });
});
