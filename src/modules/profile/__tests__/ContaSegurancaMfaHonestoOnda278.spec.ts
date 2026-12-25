import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

/**
 * Onda 278 (adaptado na integração) — Conta/Segurança.
 * A premissa original ("nenhum gate desafia o fator") foi superada pelas
 * ondas 276 (step-up admin + enrollment) e 281 (challenge de login AAL):
 * enrollment permanece. Mantidos da 278: erro distinto de vazio e revogar
 * outras sessões com erro inline.
 */
const read = (relativePath: string) =>
  readFileSync(join(process.cwd(), relativePath), "utf8");

const page = read("src/modules/profile/pages/ContaSegurancaPage.tsx");
const service = read("src/core/auth/services/MFAService.ts");
const authService = read("src/core/auth/services/AuthService.ts");

describe("ContaSeguranca MFA (onda 278 adaptado)", () => {
  it("mantém enrollment e remoção de fator, com erro distinto de vazio", () => {
    expect(service).toContain("enrollMFA");
    expect(service).toContain("auth.mfa.unenroll");
    expect(page).toContain("Não foi possível consultar o estado da autenticação agora.");
    expect(service).toContain("throw error");
    expect(page).toContain("isMFAStatusResolved");
  });

  it("revogar outras sessões continua ligado ao serviço real, com erro inline", () => {
    expect(authService).toContain('signOut({ scope: "others" })');
    expect(page).toContain("signOutOtherSessions");
    expect(page).toContain("revokeSessionsError");
    expect(page).toContain("As outras sessões não foram encerradas.");
  });
});
