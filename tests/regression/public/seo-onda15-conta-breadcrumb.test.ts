import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

import { buildTerritorialBreadcrumbItems } from "@/core/routing/seo/territorialBreadcrumb";
import type { ResolvedTerritory } from "@/core/routing/types/territoryResolution";

const read = (p: string) => readFileSync(p, "utf8");

// Onda 15: páginas de conta logada dependiam do layout/página para o
// noindex — hub da conta, editar perfil, notificações e mensagens não
// tinham Helmet nenhum e as demais só tinham <title>. A regra sobe pra
// raiz: tudo atrás do ProtectedRoute é noindex por construção.
// BreadcrumbList territorial existia, mas com nomes de slug ("Ba",
// "Nordeste De Amaralina"), item pro prefixo de estado e emissão até em
// módulo pausado (noindex) — agora nomes reais e gate pelo robots.
describe("SEO conta logada + BreadcrumbList territorial (onda 15)", () => {
  it("ProtectedRoute emite noindex, nofollow no conteúdo protegido", () => {
    const gate = read("src/core/routing/components/ProtectedRoute.tsx");
    expect(gate).toContain("ProtectedContent");
    expect(gate).toContain('content="noindex, nofollow"');
    // os dois retornos de conteúdo (superfície de privacidade e normal)
    expect(gate.match(/<ProtectedContent>/g)?.length).toBe(2);
  });

  it("páginas de conta sem Helmet próprio seguem cobertas pelo gate", () => {
    // hub, editar perfil, notificações e mensagens não precisam ganhar
    // Helmet local: a cobertura é do ProtectedRoute que as envolve.
    for (const f of [
      "src/modules/profile/pages/ContaHubPage.tsx",
      "src/modules/profile/pages/ContaEditarPerfilPage.tsx",
      "src/app/pages/NotificationsPage.tsx",
      "src/app/pages/MessagingInboxPage.tsx",
    ]) {
      expect(read(f)).not.toContain('name="robots"');
    }
    const routes = read("src/app/routes/sections/AppLayoutRoutes.tsx");
    expect(routes).toContain("protectedElement(<P.ContaPage />)");
    expect(routes).toContain("protectedElement(<P.NotificationsPage />)");
    expect(routes).toContain("protectedElement(<P.MessagingInboxPage />)");
  });

  it("BreadcrumbList só sai em página indexável e com escape de <", () => {
    const seo = read("src/core/routing/seo/TerritorialSEO.tsx");
    expect(seo).toContain("seoPolicy.robots.startsWith('index')");
    expect(seo).toContain("structuredData.breadcrumb &&");
    expect(seo).toContain("serializeJsonLd(structuredData.breadcrumb)");
    expect(seo).toContain("replace(/</g, '\\\\u003c')");
  });

  it("breadcrumb usa nomes reais e ignora o prefixo de estado", () => {
    const resolved = {
      kind: "location",
      location: {
        name: "Nordeste de Amaralina",
        metadata: { city_name: "Salvador" },
      },
    } as unknown as NonNullable<ResolvedTerritory>;

    const items = buildTerritorialBreadcrumbItems(
      resolved,
      "/ba/salvador/nordeste-de-amaralina/empresas",
      "empresas",
    );

    expect(items.map((i) => i.name)).toEqual([
      "Salvador",
      "Nordeste de Amaralina",
      "Empresas",
    ]);
    expect(items.map((i) => i.position)).toEqual([1, 2, 3]);
    expect(items[0].item).toMatch(/\/ba\/salvador$/);
    expect(items[2].item).toMatch(
      /\/ba\/salvador\/nordeste-de-amaralina\/empresas$/,
    );
    expect(items.some((i) => i.name === "Ba")).toBe(false);
  });

  it("breadcrumb humaniza segmento abaixo do módulo com conectores PT", () => {
    const resolved = {
      kind: "location",
      location: {
        name: "Pituba",
        metadata: { city_name: "Salvador" },
      },
    } as unknown as NonNullable<ResolvedTerritory>;

    const items = buildTerritorialBreadcrumbItems(
      resolved,
      "/ba/salvador/pituba/comunidade/feed",
      "comunidade",
    );

    expect(items.map((i) => i.name)).toEqual([
      "Salvador",
      "Pituba",
      "Comunidade",
      "Feed",
    ]);
  });
});
