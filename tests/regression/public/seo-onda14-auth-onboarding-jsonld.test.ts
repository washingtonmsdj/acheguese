import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const read = (p: string) => readFileSync(p, "utf8");

// Onda 14: fluxo auth/onboarding auditado — login/cadastro/confirmação/
// primeiro-acesso/aceite/reset já tinham noindex; faltavam /onboarding
// (rota pública sem Helmet, herdava a identidade da raiz), o
// redirecionador /q/:token e o formulário logado de empresa.
// JSON-LD TouristAttraction (guia) e Service (serviços) entram com o
// mesmo gate de módulo ativo do JobPosting da onda 11.
describe("SEO auth/onboarding + JSON-LD guia/serviços (onda 14)", () => {
  it("fluxo auth inteiro com noindex", () => {
    for (const f of [
      "src/app/pages/LoginPage.tsx",
      "src/app/pages/ResetPasswordPage.tsx",
      "src/app/pages/EmailChangeConfirmationPage.tsx",
      "src/app/features/onboarding/pages/CadastroPage.tsx",
      "src/app/features/onboarding/pages/CadastroConfirmacaoPage.tsx",
      "src/app/features/onboarding/pages/CadastroPrimeiroAcessoPage.tsx",
      "src/app/features/onboarding/pages/AceiteTermosPage.tsx",
    ]) {
      expect(read(f)).toContain('content="noindex, nofollow"');
    }
  });

  it("/onboarding ganha Helmet próprio com noindex", () => {
    const page = read("src/app/pages/OnboardingPage.tsx");
    expect(page).toContain("<title>Escolha seu bairro | Achegue-se</title>");
    expect(page).toContain('content="noindex, nofollow"');
  });

  it("/q/:token redirecionador com noindex nos dois estados", () => {
    const page = read("src/core/qr/pages/QrResolverPage.tsx");
    expect(page).toContain("QrResolverNoIndex");
    expect(page).toContain('content="noindex, nofollow"');
    expect(page.match(/<QrResolverNoIndex \/>/g)?.length).toBe(2);
  });

  it("formulário logado de empresa com noindex", () => {
    expect(read("src/modules/business/pages/CriarEmpresaPage.tsx")).toContain(
      'content="noindex, nofollow"',
    );
  });

  it("TouristAttraction gated, sem dado inventado", () => {
    const page = read("src/modules/guide/pages/TouristPointDetailPage.tsx");
    expect(page).toContain("buildTouristAttractionSchema");
    expect(page).toContain("'TouristAttraction'");
    expect(page).toContain("isLaunchSurfaceEnabled('touristPoints')");
    expect(page).toContain("point.status !== 'published'");
    expect(page).toContain("Math.abs(point.latitude) <= 90");
    expect(page).toContain("rating >= 1 && rating <= 5 && reviewCount > 0");
    expect(page).toContain('type="application/ld+json"');
  });

  it("Service do catálogo gated com categorias do SSOT", () => {
    const page = read(
      "src/modules/professionals/services/pages/ServicosLandingPage.tsx",
    );
    expect(page).toContain('isLaunchSurfaceEnabled("services")');
    expect(page).toContain('"@type": "Service"');
    expect(page).toContain("SERVICE_CATEGORY_OPTIONS");
    expect(page).toContain('type="application/ld+json"');
  });
});
