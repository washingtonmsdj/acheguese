import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

import {
  moduleSeoRobots,
  resolveSeoPolicy,
} from "@/core/routing/seo/territorialSeoPolicy";

const read = (p: string) => readFileSync(p, "utf8");

// Onda 12: páginas standalone (fora do layout territorial) emitiam robots
// próprio sem o gate de módulo pausado — evento/classificado/vendedor/
// educação indexáveis com o módulo paused, divergindo do sitemap e do
// territorialSeoPolicy. GastronomyPremiumDetailPage e GastronomyLandingPage
// só tinham title/description: share caía no fallback de marca e robots
// dependia do layout. Helper único moduleSeoRobots fecha a classe; ativar
// o módulo no registry libera index sem editar SEO.
describe("SEO robots standalone pausado + gastronomia premium/landing (onda 12)", () => {
  it("moduleSeoRobots: pausado e entidade noindex, ativo indexável", () => {
    for (const module of [
      "classifieds",
      "education",
      "jobs",
      "community",
      "mobility",
    ] as const) {
      expect(moduleSeoRobots(module)).toBe("noindex, follow");
    }
    // Portal ativo (2026-12-13): events/gastronomy indexaveis.
    expect(moduleSeoRobots("events")).toContain("index, follow");
    expect(moduleSeoRobots("gastronomy")).toContain("index, follow");
    expect(moduleSeoRobots("business")).toContain("index, follow");
    // Entidade encerrada/inativa vence mesmo com módulo ativo.
    expect(moduleSeoRobots("business", true)).toBe("noindex, follow");
    expect(moduleSeoRobots("business", false)).toContain("index, follow");
    // Territorial e standalone usam a mesma regra.
    expect(resolveSeoPolicy("/ba/salvador/pituba/eventos").robots).toBe(
      moduleSeoRobots("events"),
    );
    const policy = read("src/core/routing/seo/territorialSeoPolicy.ts");
    expect(policy).toContain("export function moduleSeoRobots(");
    expect(policy).toContain("robots: productModule ? moduleSeoRobots(productModule)");
  });

  it("evento standalone: detalhe e lista com gate events", () => {
    const detail = read("src/modules/community-events/pages/EventDetailPage.tsx");
    expect(detail).toContain("moduleSeoRobots(");
    expect(detail).toContain("'events',");
    expect(detail).toContain("event.status === 'finalizado'");
    const list = read("src/modules/community-events/pages/EventsListPage.tsx");
    expect(list).toContain("moduleSeoRobots('events')");
  });

  it("classificado e vendedor: noIndex com classifieds pausado", () => {
    const detail = read("src/modules/classifieds/pages/ClassificadoDetailPage.tsx");
    expect(detail).toContain('!isLaunchSurfaceEnabled("classifieds")');
    expect(detail).toContain("classificado.status !== CLASSIFIED_STATUS.ACTIVE");
    const seller = read("src/modules/classifieds/pages/VendedorPerfilPage.tsx");
    expect(seller).toContain('noIndex={!isLaunchSurfaceEnabled("classifieds")}');
  });

  it("educação standalone: detalhe e explorador com gate education", () => {
    const detail = read(
      "src/modules/business/education/pages/EducationDetailPage.tsx",
    );
    expect(detail).toMatch(/moduleSeoRobots\(\s*'education'/);
    const explorer = read(
      "src/modules/business/education/pages/EducationExplorerPage.tsx",
    );
    expect(explorer).toContain("moduleSeoRobots('education')");
  });

  it("gastronomia premium/landing: robots + og/twitter, sem foto inventada", () => {
    const premium = read(
      "src/modules/business/gastronomy/pages/GastronomyPremiumDetailPage.tsx",
    );
    expect(premium).toMatch(/moduleSeoRobots\(\s*'gastronomy'/);
    expect(premium).toContain('property="og:title"');
    expect(premium).toContain('name="twitter:card"');
    // Banner real da empresa; sem banner, fallback de marca.
    expect(premium).toContain(
      "business.banner_url || buildPublicAbsoluteUrl('/og-image.png')",
    );
    const landing = read(
      "src/modules/business/gastronomy/pages/GastronomyLandingPage.tsx",
    );
    expect(landing).toContain("moduleSeoRobots('gastronomy')");
    expect(landing).toContain('property="og:title"');
    expect(landing).toContain('name="twitter:card"');
    expect(landing).toContain("buildPublicAbsoluteUrl('/og-image.png')");
    // Sem canonical inventado: canonical territorial vem do layout.
    expect(landing).not.toContain('rel="canonical"');
    expect(premium).not.toContain('rel="canonical"');
  });
});
