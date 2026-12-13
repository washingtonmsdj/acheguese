import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const read = (p: string) => readFileSync(p, "utf8");

// Onda 20: (1) as superficies operacionais/logadas da mobilidade
// (Passageiro/Motorista/Motoboy/DriverProfile/Buscando/Track/Historico/
// Contatos de emergencia/Cadastro de motorista) nao emitiam robots
// nenhum — na ativacao do modulo herdariam indexacao, expondo ganhos,
// corridas, CNH e contatos pessoais. A landing publica ganhou o gate de
// lifecycle na onda 19; as operacionais ganham noindex, nofollow FIXO
// via componente compartilhado, em todos os retornos de topo.
// (2) Person/ProfilePage de motorista/motoboy NAO se aplica: nao existe
// perfil publico de motorista — o DriverProfilePage e o perfil do
// proprio motorista (ganhos de 30 dias, numero da CNH), superficie
// operacional. Inventar schema Person ali exporia dado pessoal; o
// correto e noindex e a ausencia do schema travada aqui.
// (3) As telas da Central (/central/motorista, /central/motoboy) ja sao
// cobertas pelo CentralLayout (noindex, nofollow) — travado aqui.
const OPERATIONAL_PAGES: Record<string, number> = {
  "src/modules/mobility/pages/PassageiroPage.tsx": 2,
  "src/modules/mobility/pages/MotoristaPage.tsx": 3,
  "src/modules/mobility/pages/MotoboyPage.tsx": 3,
  "src/modules/mobility/pages/DriverProfilePage.tsx": 3,
  "src/modules/mobility/pages/BuscandoMotoristaPage.tsx": 1,
  "src/modules/mobility/pages/TrackRidePage.tsx": 3,
  "src/modules/mobility/pages/HistoricoPage.tsx": 1,
  "src/modules/mobility/pages/EmergencyContactsPage.tsx": 2,
  "src/modules/mobility/pages/CriarMotoristaPage.tsx": 1,
};

describe("SEO mobilidade operacional noindex (onda 20)", () => {
  it("componente compartilhado emite noindex, nofollow fixo via Helmet", () => {
    const component = read(
      "src/modules/mobility/components/MobilityOperationalSeo.tsx",
    );
    expect(component).toContain("react-helmet-async");
    expect(component).toContain(
      '<meta name="robots" content="noindex, nofollow" />',
    );
    // fixo: nao depende do gate de lifecycle do modulo
    expect(component).not.toContain("moduleSeoRobots");
    expect(component).not.toContain("isProductModuleEnabled");
  });

  for (const [page, minReturns] of Object.entries(OPERATIONAL_PAGES)) {
    it(`${page} renderiza o noindex operacional em todos os retornos de topo`, () => {
      const source = read(page);
      const usages = source.split("<MobilityOperationalSeo />").length - 1;
      expect(usages).toBeGreaterThanOrEqual(minReturns);
      expect(source).toContain("MobilityOperationalSeo");
    });
  }

  it("landing publica da mobilidade NAO ganha noindex fixo (segue o gate da onda 19)", () => {
    const landing = read("src/modules/mobility/pages/MobilidadeLandingPage.tsx");
    expect(landing).not.toContain("MobilityOperationalSeo");
    expect(landing).toContain('moduleSeoRobots("mobility")');
  });

  it("nenhuma pagina de mobilidade emite Person/ProfilePage (sem perfil publico de motorista)", () => {
    for (const page of Object.keys(OPERATIONAL_PAGES)) {
      const source = read(page);
      expect(source).not.toContain('"@type": "Person"');
      expect(source).not.toContain('"@type": "ProfilePage"');
      expect(source).not.toContain("aggregateRating");
    }
    const landing = read("src/modules/mobility/pages/MobilidadeLandingPage.tsx");
    expect(landing).not.toContain('"@type": "Person"');
  });

  it("DriverProfilePage e o perfil do proprio motorista (ganhos/CNH), nao perfil publico", () => {
    const page = read("src/modules/mobility/pages/DriverProfilePage.tsx");
    // consome a identidade do proprio motorista logado, sem parametro de
    // outro motorista na rota — nada de schema publico aqui
    expect(page).toContain("useDriverProfile()");
    expect(page).toContain("getDriverEarnings");
    expect(page).not.toContain("professionalProfileSchema");
  });

  it("Central de motorista/motoboy segue coberta pelo noindex do CentralLayout", () => {
    const layout = read("src/modules/central/components/CentralLayout.tsx");
    expect(layout).toContain(
      '<meta name="robots" content="noindex, nofollow" />',
    );
    for (const page of [
      "src/modules/central/pages/CentralMotoristaPage.tsx",
      "src/modules/central/pages/CentralMotoboyPage.tsx",
    ]) {
      const source = read(page);
      expect(source).not.toContain("index, follow");
      expect(source).not.toContain('"@type": "Person"');
    }
  });

  it("policy territorial tem o override operacional antes do gate do modulo", () => {
    const policy = read("src/core/routing/seo/territorialSeoPolicy.ts");
    expect(policy).toContain("MOBILITY_OPERATIONAL_SEGMENTS");
    expect(policy).toContain('"passageiro"');
    expect(policy).toContain('"motorista"');
    expect(policy).toContain('"motoboy"');
    expect(policy).toContain('"contatos-emergencia"');
    const overrideAt = policy.indexOf("hasMobilityOperationalSegment(canonicalPath)");
    const gateAt = policy.indexOf("getAppModuleSlugFromPath(canonicalPath)");
    expect(overrideAt).toBeGreaterThan(-1);
    expect(gateAt).toBeGreaterThan(overrideAt);
  });
});
