import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const root = process.cwd();
const read = (rel: string) => readFileSync(join(root, rel), "utf8");

const mfaService = read("src/core/auth/services/MFAService.ts");
const useMfa = read("src/core/auth/hooks/useMFA.ts");
const authService = read("src/core/auth/services/AuthService.ts");
const registry = read(
  "src/core/messaging/providers/messagingProviderRegistry.ts",
);
const messagingIndex = read("src/core/messaging/index.ts");
const providerScope = read("src/app/config/messagingProviderScope.ts");

describe("Mensagens+Auth SSOT onda 17", () => {
  it("não expõe sinais mortos de carência/dispensa do tracker MFA", () => {
    for (const source of [mfaService, useMfa]) {
      expect(source).not.toContain("gracePeriodExpiresAt");
      expect(source).not.toContain("gracePeriodDaysRemaining");
      expect(source).not.toContain("isInGracePeriod");
      expect(source).not.toContain("isExempt");
      expect(source).not.toContain("exemptionReason");
      expect(source).not.toContain("daysRemaining");
    }
    expect(mfaService).not.toContain("grace_period_expires_at");
    expect(mfaService).not.toContain("is_exempt");
    expect(mfaService).not.toContain("exemption_reason");
  });

  it("exigência de MFA vem só do broker, fail-closed", () => {
    expect(mfaService).toContain("SessionRpcService.checkMfaRequired()");
    expect(mfaService).toContain(
      "throw new Error('session-rpc returned no MFA requirement')",
    );
    expect(mfaService).toContain("return { required: false };");
    expect(mfaService).toContain("return { required };");
    // getMFAStatus lê do tracker só metadata de enrollment.
    expect(mfaService).toContain(".select('enrolled_at,last_verified_at')");
  });

  it("normalização do captcha tem fonte única nos 5 fluxos", () => {
    expect(authService).toContain("function normalizeCaptchaToken(");
    const uses = authService.match(/normalizeCaptchaToken\(/g) ?? [];
    // 1 definição + 5 usos (signUp, signIn, username, reset, resend).
    expect(uses).toHaveLength(6);
    expect(authService).not.toContain("data.captchaToken?.trim()");
    expect(authService).not.toContain(
      "const normalizedCaptchaToken = captchaToken?.trim();",
    );
    // Nomes preservados p/ as travas de contrato existentes.
    expect(authService).toContain(
      "const captchaToken = normalizeCaptchaToken(data.captchaToken);",
    );
    expect(authService).toContain(
      "const normalizedCaptchaToken = normalizeCaptchaToken(captchaToken);",
    );
    expect(authService).toContain(
      "captchaToken: normalizedCaptchaToken",
    );
  });

  it("registry é a autoridade única dos providers de inbox (só business no MVP)", () => {
    expect(registry).toContain("business: businessMessagingProvider");
    expect(registry).not.toContain("classifiedsMessagingProvider");
    expect(registry).not.toContain("communityMessagingProvider");
    expect(registry).toContain(
      "export function getRegisteredMessagingProviderIds()",
    );
    expect(messagingIndex).toContain("getRegisteredMessagingProviderIds");
  });

  it("scope deriva do registry e só aplica lifecycle, sem lista duplicada", () => {
    expect(providerScope).toContain("getRegisteredMessagingProviderIds()");
    expect(providerScope).not.toContain("PROVIDER_ORDER");
    expect(providerScope).not.toContain("getMessagingProvider(providerId)");
    expect(providerScope).toContain('isPlatformCapabilityEnabled("messaging")');
    expect(providerScope).toContain("isProductModuleEnabled(productModule)");
    // Mapa provider->módulo permanece (lifecycle), inclusive pausados.
    expect(providerScope).toContain('classifieds: "classifieds"');
    expect(providerScope).toContain('community: "community"');
  });
});
