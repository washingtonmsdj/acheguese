import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

import { generateBreadcrumbSchema } from "@/shared/utils/seo/jsonLd";

const read = (p: string) => readFileSync(p, "utf8");

// Onda 16: (1) a Central tinha gate de noindex no layout dono das rotas,
// mas o Admin não — nenhuma página/layout de /admin emitia robots e a
// árvore inteira era indexável. O gate sobe pro AdminLayout, em todos os
// retornos de conteúdo (loading, acesso restrito e painel).
// (2) BreadcrumbList existia no territorial (onda 15), na empresa e na
// gastronomia, mas as páginas standalone de detalhe emitiam só a
// entidade (Product/JobPosting/ProfilePage/Event/TouristAttraction) —
// agora emitem BreadcrumbList junto, sempre atrás do mesmo gate que
// decide o noindex da página (módulo pausado/entidade inativa = nada).
describe("SEO admin gate + BreadcrumbList standalone (onda 16)", () => {
  it("AdminLayout emite noindex, nofollow em todos os retornos de conteúdo", () => {
    const layout = read("src/modules/admin/pages/AdminLayout.tsx");
    expect(layout).toContain('import { Helmet } from "react-helmet-async"');
    expect(layout).toContain(
      '<meta name="robots" content="noindex, nofollow" />',
    );
    // loading + acesso restrito + painel usam o mesmo elemento do gate
    expect(layout.match(/\{adminNoIndex\}/g)?.length).toBe(3);
    const routes = read("src/app/routes/sections/AdminRoutes.tsx");
    expect(routes).toContain("<P.AdminLayout");
  });

  it("Central segue com o gate no layout (paridade admin/central)", () => {
    const central = read("src/modules/central/components/CentralLayout.tsx");
    expect(central).toContain(
      '<meta name="robots" content="noindex, nofollow" />',
    );
  });

  it("generateBreadcrumbSchema monta ListItem com posição e item", () => {
    const schema = generateBreadcrumbSchema([
      { name: "Início", url: "https://acheguese.com.br/" },
      { name: "Vagas", url: "https://acheguese.com.br/ba/salvador/vagas" },
    ]);
    expect(schema["@type"]).toBe("BreadcrumbList");
    expect(schema.itemListElement.map((i) => i.position)).toEqual([1, 2]);
    expect(schema.itemListElement[1].name).toBe("Vagas");
  });

  it("classificado e vendedor emitem BreadcrumbList atrás do gate do módulo", () => {
    const detail = read("src/modules/classifieds/pages/ClassificadoDetailPage.tsx");
    expect(detail).toContain("generateBreadcrumbSchema");
    expect(detail).toContain('isLaunchSurfaceEnabled("classifieds")');
    expect(detail).toContain("classificado.status === CLASSIFIED_STATUS.ACTIVE");
    const seller = read("src/modules/classifieds/pages/VendedorPerfilPage.tsx");
    expect(seller).toContain("generateBreadcrumbSchema");
    expect(seller).toContain('isLaunchSurfaceEnabled("classifieds")');
  });

  it("vaga emite BreadcrumbList junto do JobPosting, schema calculado uma vez", () => {
    const vaga = read("src/modules/classifieds/jobs/pages/VagaDetailPublicPage.tsx");
    expect(vaga).toContain(
      "const jobPostingSchema = buildJobPostingSchema(vaga, pageUrl, city, state);",
    );
    expect(vaga).toContain("generateBreadcrumbSchema");
    expect(vaga).toContain("...(jobPostingSchema && pageUrl");
  });

  it("evento emite BreadcrumbList só com robots indexável", () => {
    const evento = read("src/modules/community-events/pages/EventDetailPage.tsx");
    expect(evento).toContain("const eventSeoRobots = moduleSeoRobots(");
    expect(evento).toContain("eventSeoRobots.startsWith('index')");
    expect(evento).toContain("generateBreadcrumbSchema");
  });

  it("educação e ponto turístico emitem BreadcrumbList com o gate da entidade", () => {
    const edu = read("src/modules/business/education/pages/EducationDetailPage.tsx");
    expect(edu).toMatch(/moduleSeoRobots\(\s*'education'/);
    expect(edu).toMatch(/educationRobots\.startsWith\(\s*'index'/);
    expect(edu).toContain("generateBreadcrumbSchema");
    const tour = read("src/modules/guide/pages/TouristPointDetailPage.tsx");
    expect(tour).toContain("const touristBreadcrumbSchema = touristAttractionSchema");
    expect(tour).toContain("generateBreadcrumbSchema");
  });
});
