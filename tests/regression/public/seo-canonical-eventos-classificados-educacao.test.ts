import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const read = (p: string) => readFileSync(p, "utf8");

// Onda 9: detalhe/lista de eventos, detalhe de classificado e educação
// emitem canonical + og:url próprios; og:image nunca vazia (fallback
// /og-image.png); encerrado/cancelado/vendido/não-encontrado = noindex.
describe("SEO canonical eventos/classificados/educação (onda 9)", () => {
  it("detalhe de evento: canonical/og:url do detalhe, og:image com fallback, noindex encerrado/cancelado", () => {
    const src = read("src/modules/community-events/pages/EventDetailPage.tsx");
    expect(src).toContain("eventUrls.eventDetail(event.id)");
    expect(src).toContain('rel="canonical"');
    expect(src).toContain('property="og:url"');
    expect(src).toContain("event.cover_image_url || buildPublicAbsoluteUrl('/og-image.png')");
    expect(src).toContain("event.status === 'finalizado'");
    expect(src).toContain("event.status === 'cancelado'");
    expect(src).toContain(
      "const eventSeoRobots = moduleSeoRobots(\n    'events',\n    event.status === 'finalizado' || event.status === 'cancelado',\n  );",
    );
    expect(src).toContain('<meta name="robots" content={eventSeoRobots} />');
  });

  it("lista de eventos: canonical/og:url/og:image próprios", () => {
    const src = read("src/modules/community-events/pages/EventsListPage.tsx");
    expect(src).toContain("buildPublicAbsoluteUrl(eventUrls.events)");
    expect(src).toContain('property="og:url"');
    expect(src).toContain('property="og:image"');
  });

  it("detalhe de classificado: SEO com canonical público, foto e noindex fora de active", () => {
    const src = read("src/modules/classifieds/pages/ClassificadoDetailPage.tsx");
    expect(src).toContain("classifiedUrlService.buildPublicUrl(classificado)");
    expect(src).toContain("image={photos[0]}");
    expect(src).toContain(
      "noIndex={\n          !isLaunchSurfaceEnabled(\"classifieds\") ||\n          classificado.status !== CLASSIFIED_STATUS.ACTIVE\n        }",
    );
    expect(src).toContain('<SEO title="Anúncio não encontrado" noIndex />');
  });

  it("educação detalhe e explorador: og:url = canonical e og:image presente", () => {
    const detail = read("src/modules/business/education/pages/EducationDetailPage.tsx");
    expect(detail).toContain('<meta property="og:url" content={canonicalUrl} />');
    expect(detail).toContain('property="og:image"');
    const explorer = read("src/modules/business/education/pages/EducationExplorerPage.tsx");
    expect(explorer).toContain("buildPublicAbsoluteUrl(canonicalPath)");
    expect(explorer).toContain('property="og:url"');
    expect(explorer).toContain('property="og:image"');
  });
});
