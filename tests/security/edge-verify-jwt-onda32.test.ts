import { describe, expect, it } from "vitest";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";

// Onda 32: auditoria das Edge Functions com verify_jwt = false — a
// superfície que faltava no relatório geral depois de prazos (17–24),
// search_path (25), grants (26–27), views DEFINER (29), RLS/policies
// de tabelas (30) e storage (31). Ninguém tinha cruzado o
// supabase/config.toml com o código de cada função pública: desligar
// a verificação de JWT do gateway só é seguro se a função tiver um
// controle compensatório próprio (segredo de cron, assinatura de
// webhook, OIDC, Turnstile, usuário autenticado ou conteúdo público
// por desenho com rate limit).
//
// Resultado da auditoria (69 funções com seção no config; 69
// diretórios em supabase/functions, sem órfãos dos dois lados):
// 54 com verify_jwt = true (gateway exige JWT) e exatamente 15 com
// verify_jwt = false, TODAS com controle compensatório provado no
// código (classificação congelada abaixo):
// - segredo de cron (_shared requireCronSecret): auto-dispatch-ride,
//   media-assets-cleanup, process-timeouts;
// - assinatura de webhook: billing-webhook (Stripe constructEvent),
//   resend-emergency-webhook (Svix);
// - OIDC do GitHub com claims exatos (repo/ref/workflow/sha):
//   ci-auth-fixture-session;
// - Turnstile + rate limit: create-professional-lead,
//   register-community-interest, submit-dpo-request;
// - pré-autenticação por desenho (login) + rate limit estrito:
//   auth-username-login;
// - caminho duplo cron OU usuário autenticado + rate limit por
//   usuário: send-emergency-email;
// - conteúdo público por desenho + rate limit: get-push-config (só a
//   chave pública VAPID), sitemap, track-public-view,
//   nominatim-proxy (upstream fixo; SSRF fechado nas ondas 5–29).
//
// Defeito real achado e corrigido nesta onda: o requireCronSecret do
// _shared comparava o CRON_SECRET com === (saída antecipada, vaza
// comprimento e prefixo por temporização) — era o ÚNICO sítio do
// repo comparando segredo com ===. Correção na raiz: comparação de
// tempo constante (secretEquals, XOR sobre todos os bytes, sem saída
// antecipada), valendo pros 4 chamadores de uma vez.

const ROOT = process.cwd();
const CONFIG_PATH = join(ROOT, "supabase", "config.toml");
const FUNCTIONS_DIR = join(ROOT, "supabase", "functions");
const SHARED_SECURITY_PATH = join(FUNCTIONS_DIR, "_shared", "security.ts");

function extractVerifyJwt(configText: string): Map<string, boolean> {
  const result = new Map<string, boolean>();
  let current: string | null = null;
  for (const line of configText.split("\n")) {
    const section = line.match(/^\[functions\.([^\]]+)\]/);
    if (section) {
      current = section[1];
      continue;
    }
    if (/^\[/.test(line)) {
      current = null;
      continue;
    }
    const flag = line.match(/^\s*verify_jwt\s*=\s*(true|false)/);
    if (flag && current) result.set(current, flag[1] === "true");
  }
  return result;
}

function findNaiveSecretComparison(source: string): boolean {
  return /(cronHeader|bearerToken)\s*===\s*cronSecret|cronSecret\s*===/.test(
    source,
  );
}

// nome -> marcadores que provam o controle compensatório no index.ts
const PUBLIC_FUNCTION_CONTROLS: Record<string, string[]> = {
  "auth-username-login": ["rateLimitMiddleware"],
  "ci-auth-fixture-session": ["jwtVerify", "EXPECTED_REPOSITORY"],
  "auto-dispatch-ride": ["requireCronSecret"],
  "billing-webhook": ["stripe-signature", "constructEvent"],
  "media-assets-cleanup": ["requireCronSecret"],
  "create-professional-lead": ["verifyTurnstileToken"],
  "get-push-config": ["vapidPublicKey", "rateLimitMiddleware"],
  "nominatim-proxy": ["rateLimitMiddleware"],
  "process-timeouts": ["requireCronSecret"],
  "register-community-interest": ["verifyTurnstileToken"],
  "send-emergency-email": ["requireCronSecret", "requireAuthenticatedUser"],
  "resend-emergency-webhook": ["svix-signature", "webhookVerifier.verify"],
  sitemap: ["rateLimitMiddleware"],
  "submit-dpo-request": ["verifyTurnstileToken"],
  "track-public-view": ["rateLimitMiddleware"],
};

const configText = readFileSync(CONFIG_PATH, "utf8");
const verifyJwt = extractVerifyJwt(configText);

describe("onda32: Edge Functions com verify_jwt = false", () => {
  it("o conjunto público é exatamente o classificado (15 funções)", () => {
    const publicFunctions = [...verifyJwt.entries()]
      .filter(([, enabled]) => !enabled)
      .map(([name]) => name)
      .sort();
    expect(publicFunctions).toEqual(
      Object.keys(PUBLIC_FUNCTION_CONTROLS).sort(),
    );
  });

  it("toda função em disco tem seção no config e vice-versa", () => {
    const dirs = readdirSync(FUNCTIONS_DIR, { withFileTypes: true })
      .filter((entry) => entry.isDirectory() && !entry.name.startsWith("_"))
      .map((entry) => entry.name)
      .sort();
    expect(dirs).toEqual([...verifyJwt.keys()].sort());
  });

  it("todas as demais funções exigem JWT no gateway", () => {
    for (const [name, enabled] of verifyJwt) {
      if (!(name in PUBLIC_FUNCTION_CONTROLS)) {
        expect(enabled, name).toBe(true);
      }
    }
  });

  it("cada função pública prova o seu controle compensatório", () => {
    for (const [name, markers] of Object.entries(PUBLIC_FUNCTION_CONTROLS)) {
      const source = readFileSync(join(FUNCTIONS_DIR, name, "index.ts"), "utf8");
      for (const marker of markers) {
        expect(source, `${name} deveria conter ${marker}`).toContain(marker);
      }
    }
  });

  it("get-push-config expõe só a chave pública VAPID", () => {
    const source = readFileSync(
      join(FUNCTIONS_DIR, "get-push-config", "index.ts"),
      "utf8",
    );
    expect(source).toContain("vapidPublicKey");
    expect(source).not.toMatch(/VAPID_PRIVATE|vapidPrivateKey/);
  });

  it("requireCronSecret compara o segredo em tempo constante", () => {
    const source = readFileSync(SHARED_SECURITY_PATH, "utf8");
    expect(findNaiveSecretComparison(source)).toBe(false);
    expect(source).toContain("function secretEquals(");
    expect(source).toContain("diff |= ");
    expect(source).toMatch(/requireCronSecret[\s\S]*?secretEquals\(/);
  });

  it("os detectores mordem: mutações sintéticas são detectadas", () => {
    const mutatedConfig = configText.replace(
      "[functions.sitemap]\nverify_jwt = false",
      "[functions.sitemap]\nverify_jwt = false\n\n[functions.health-check]\nverify_jwt = false",
    );
    const mutatedPublic = [...extractVerifyJwt(mutatedConfig).entries()]
      .filter(([, enabled]) => !enabled)
      .map(([name]) => name)
      .sort();
    expect(mutatedPublic).not.toEqual(
      Object.keys(PUBLIC_FUNCTION_CONTROLS).sort(),
    );
    expect(mutatedPublic).toContain("health-check");

    const mutatedHelper =
      "if (cronHeader === cronSecret || bearerToken === cronSecret) return null;";
    expect(findNaiveSecretComparison(mutatedHelper)).toBe(true);
  });
});
