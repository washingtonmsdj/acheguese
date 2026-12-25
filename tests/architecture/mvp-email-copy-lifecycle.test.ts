import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const emailService = readFileSync(
  "src/core/notifications/services/EmailService.ts",
  "utf8",
);
const lifecycle = readFileSync(
  "src/shared/config/productModuleRegistry.ts",
  "utf8",
);

function welcomeTemplateBlock(): string {
  const start = emailService.indexOf("private static getWelcomeEmailTemplate");
  const end = emailService.indexOf("private static getMFASetupConfirmationTemplate");
  return emailService.slice(start, end);
}

describe("MVP welcome email copy", () => {
  it("keeps paused Jobs out of the welcome promise", () => {
    // Services foi ativado pela decisao do dono de 2026-12-13; a copy de
    // boas-vindas segue sem prometer servicos/oportunidades, e Jobs
    // continua pausado fora da promessa.
    expect(lifecycle).toContain('services: { status: "active" }');
    expect(lifecycle).toMatch(/jobs:\s*\{[\s\S]*?status: "paused"/);

    const welcome = welcomeTemplateBlock();
    expect(welcome).not.toContain("explore serviços e oportunidades");
    expect(welcome).not.toContain("serviços e oportunidades");
  });

  it("describes the active Business discovery surfaces instead", () => {
    const welcome = welcomeTemplateBlock();

    expect(welcome).toContain("encontre empresas");
    expect(welcome).toContain("Busca");
    expect(welcome).toContain("Mapa");
    expect(welcome).toContain("Perto de mim");
  });
});
