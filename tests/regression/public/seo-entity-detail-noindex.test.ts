import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const read = (p: string) => readFileSync(p, "utf8");

// Auditoria SEO entidade-detalhe: páginas de detalhe liam só o gate do
// módulo (moduleSeoRobots('<modulo>')), sem o veredito da entidade.
// Queries públicas filtram status/visibility, mas a meta não pode depender
// só disso — entidade não-publicada/inativa/não-listada alcançável por
// link, cache ou preview saía indexável (e com JSON-LD). Mesmo padrão do
// evento finalizado e do ponto turístico não-publicado.
describe("SEO detalhe — entidade vence o gate do módulo", () => {
  it("profissional public_unlisted é noindex (visibility propagada até a página)", () => {
    const page = read("src/modules/professionals/pages/ProfissionalPublicPage.tsx");
    expect(page).toContain('profile.visibility !== "public_listed"');
    expect(page).not.toContain('moduleSeoRobots("services")');
    // A visibility precisa viajar query -> service -> hook -> página;
    // sem isso a página não tem como distinguir listado de não-listado.
    const queries = read("src/core/professional/services/professional.queries.ts");
    expect(queries).toContain("is_verified, is_accepting_clients, visibility,");
    expect(queries).toContain("visibility: data.visibility,");
    const hook = read("src/modules/professionals/hooks/useProfessionalBySlug.ts");
    expect(hook).toContain('visibility: "public_listed" | "public_unlisted"');
  });

  it("educação draft/paused é noindex e sem BreadcrumbList", () => {
    const page = read("src/modules/business/education/pages/EducationDetailPage.tsx");
    expect(page).toContain("profile.status !== 'published'");
    expect(page).toContain('<meta name="robots" content={educationRobots} />');
    expect(page).toContain("{educationRobots.startsWith('index') && (");
    expect(page).not.toContain("moduleSeoRobots('education')");
  });

  it("gastronomia premium inativa é noindex", () => {
    const page = read(
      "src/modules/business/gastronomy/pages/GastronomyPremiumDetailPage.tsx",
    );
    expect(page).toContain(
      "business.status !== 'active' || profile.status !== 'active'",
    );
    expect(page).not.toContain("moduleSeoRobots('gastronomy')");
  });

  it("canal de comunicação inativo/inexistente: uma meta robots só", () => {
    const page = read(
      "src/modules/communication-territorial/pages/CommunicationCompanyDetailsPage.tsx",
    );
    expect(page).toContain("!channel || channel.status !== 'active'");
    expect(page).toContain('<meta name="robots" content={channelRobots} />');
    // Antes havia duas metas robots conflitantes sem canal.
    expect(page.match(/name="robots"/g)).toHaveLength(1);
  });

  it("perfil pessoal inativo/suspenso/não-público é noindex com canonical", () => {
    const page = read("src/core/profiles/pages/ProfilePublicPage.tsx");
    expect(page).toContain('<meta name="robots" content={profileRobots} />');
    expect(page).toContain("profile.is_active === false");
    expect(page).toContain("profile.is_public === false");
    expect(page).toContain('rel="canonical"');
  });
});
