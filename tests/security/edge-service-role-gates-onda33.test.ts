import { describe, expect, it } from "vitest";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";

// Onda 33: auditoria da capacidade service_role nas Edge Functions —
// a superfície seguinte à do gateway (onda 32). A chave service_role
// ignora RLS: toda função que a segura só é segura se tiver um portão
// de autorização provado ANTES do uso (admin, segredo de cron,
// assinatura de webhook, JWT verificado, ator derivado do token ou
// intake público com controles compensatórios). Ninguém tinha
// cruzado o inventário completo de quem segura a chave com o portão
// de cada um.
//
// Resultado da auditoria (69 funções): 66 seguram service_role
// (referência direta à chave, fábrica getSupabaseAdminClient do
// _shared/adminAuth, gateway _ai compartilhado ou cache _shared) e
// TODAS têm portão provado no código — classificação congelada
// abaixo:
// - admin (requireAdmin/requireSuperAdmin chamados): 22 — família
//   admin-*, health-check, territorial-* de escrita e
//   territory-ai-content;
// - segredo de cron (requireCronSecret): auto-dispatch-ride,
//   media-assets-cleanup, process-timeouts;
// - assinatura de webhook: billing-webhook (Stripe constructEvent),
//   resend-emergency-webhook (Svix webhookVerifier.verify);
// - JWT verificado no _shared (verifyAuthenticatedSubject):
//   privacy-rpc, profile-rpc, role-rpc, session-rpc;
// - ator derivado do token (auth.getUser -> auth.userId passado às
//   RPCs e filtros .eq("user_id", ...); nunca id vindo do corpo):
//   os brokers *-rpc de usuário, billing-create-*, media-assets,
//   send-email (destinatário = o próprio usuário), send-push
//   (user.id !== userId é recusado), subscribe/unsubscribe-push,
//   tryon-generate, user-delete-account e user-export-data (só o
//   próprio), ai-image/ai-text/ai-vision via _ai/gateway
//   (getUserAndAdmin);
// - requireAuthenticatedUser (_shared/businessAuth):
//   mobility-create-rpc, mobility-pricing-rpc;
// - caminho duplo cron OU usuário: send-emergency-email;
// - intake público com controles: auth-username-login (rate limit +
//   RPC de lookup get_email_by_username), track-public-view (rate
//   limit + RPC de tracking validada), education-lead-rpc (gateway
//   exige JWT + rate limit + elegibilidade do perfil + campos
//   gravados fixos do servidor), create-professional-lead,
//   register-community-interest e submit-dpo-request (Turnstile),
//   nominatim-proxy (rate limit; service_role só via cache _shared).
// Sem service_role (3): ci-auth-fixture-session (cliente anon +
// signInWithPassword da fixture, portão OIDC da onda 32),
// get-push-config (só env, sem cliente de banco) e sitemap (sem
// cliente).
//
// Infraestrutura _shared fora do inventário por desenho: auditLog
// (security.ts) grava function_audit com a chave e o cache.ts só é
// importado pelo nominatim-proxy (classificado acima).
//
// Nenhum defeito de produção nesta onda: o contrato estava certo e
// vira trava permanente. A autorização fina dentro de cada RPC
// chamada pelos brokers é das travas de paridade das lanes donas
// (comunidade 16–19, mobilidade 14b etc.).

const ROOT = process.cwd();
const FUNCTIONS_DIR = join(ROOT, "supabase", "functions");

function readFunctionSource(name: string): string {
  const dir = join(FUNCTIONS_DIR, name);
  const parts: string[] = [];
  const walk = (current: string) => {
    for (const entry of readdirSync(current, { withFileTypes: true })) {
      const full = join(current, entry.name);
      if (entry.isDirectory()) walk(full);
      else if (entry.name.endsWith(".ts")) parts.push(readFileSync(full, "utf8"));
    }
  };
  walk(dir);
  return parts.join("\n");
}

function hasServiceRoleCapability(source: string): boolean {
  return (
    source.includes("SUPABASE_SERVICE_ROLE_KEY") ||
    source.includes("getSupabaseAdminClient")
  );
}

// Detecta a classe do portão a partir do código da função. Retorna
// null quando a função segura service_role sem nenhum portão
// reconhecido — é esse null que a trava proíbe fora da classificação.
function classifyGate(source: string): string | null {
  if (/requireSuperAdmin\(/.test(source)) return "admin-super";
  if (/requireAdmin\(/.test(source)) return "admin";
  if (/requireCronSecret\(/.test(source) && /requireAuthenticatedUser\(/.test(source))
    return "dual-cron-or-user";
  if (/requireCronSecret\(/.test(source)) return "cron";
  if (source.includes("constructEvent")) return "webhook-stripe";
  if (source.includes("webhookVerifier.verify")) return "webhook-svix";
  if (/verifyAuthenticatedSubject\(/.test(source)) return "verified-jwt";
  if (/requireAuthenticatedUser\(/.test(source)) return "authenticated-user";
  if (/getUserAndAdmin\(/.test(source)) return "ai-gateway";
  // Turnstile antes de token-actor: os intakes públicos chamam
  // auth.getUser só pra resolver um token opcional; o portão é o
  // Turnstile (funções verify_jwt = false da onda 32).
  if (source.includes("verifyTurnstileToken")) return "turnstile-intake";
  if (/\.auth\.getUser\(/.test(source)) return "token-actor";
  if (source.includes("get_email_by_username")) return "login-lookup";
  if (/rateLimitMiddleware\(/.test(source)) return "rate-limited-intake";
  return null;
}

// nome -> classe esperada do portão
const SERVICE_ROLE_GATES: Record<string, string> = {
  "admin-business-rpc": "admin",
  "admin-communication-rpc": "admin",
  "admin-create-user": "admin-super",
  "admin-get-user": "admin",
  "admin-get-user-auth-summary": "admin",
  "admin-highlights-rpc": "admin",
  "admin-list-users": "admin",
  "admin-notifications-rpc": "admin",
  "admin-pricing-rpc": "admin",
  "admin-privacy-rpc": "admin",
  "admin-professional-rpc": "admin",
  "admin-role-rpc": "admin-super",
  "admin-rollout-rpc": "admin",
  "admin-site-settings-rpc": "admin",
  "admin-suspend-profile": "admin",
  "admin-verify-profile": "admin",
  "health-check": "admin",
  "territorial-get-tree": "admin",
  "territorial-group-admin-rpc": "admin",
  "territorial-update-group-visibility": "admin",
  "territorial-update-location-visibility": "admin",
  "territory-ai-content": "admin",
  "auto-dispatch-ride": "cron",
  "media-assets-cleanup": "cron",
  "process-timeouts": "cron",
  "billing-webhook": "webhook-stripe",
  "resend-emergency-webhook": "webhook-svix",
  "privacy-rpc": "verified-jwt",
  "profile-rpc": "verified-jwt",
  "role-rpc": "verified-jwt",
  "session-rpc": "verified-jwt",
  "billing-create-checkout": "token-actor",
  "billing-create-portal": "token-actor",
  "billing-entitlements-rpc": "token-actor",
  "business-network-rpc": "token-actor",
  "business-reviews-rpc": "token-actor",
  "communication-rpc": "token-actor",
  "community-rpc": "token-actor",
  "contact-rpc": "token-actor",
  "delivery-rpc": "token-actor",
  "driver-document-upload": "token-actor",
  "event-rpc": "token-actor",
  "location-rpc": "token-actor",
  "media-assets": "token-actor",
  "mobility-rpc": "token-actor",
  "professional-credentials-rpc": "token-actor",
  "professional-notifications-rpc": "token-actor",
  "send-email": "token-actor",
  "send-push": "token-actor",
  "subscribe-push": "token-actor",
  "unsubscribe-push": "token-actor",
  "tryon-generate": "token-actor",
  "user-delete-account": "token-actor",
  "user-export-data": "token-actor",
  "ai-image": "ai-gateway",
  "ai-text": "ai-gateway",
  "ai-vision": "ai-gateway",
  "mobility-create-rpc": "authenticated-user",
  "mobility-pricing-rpc": "authenticated-user",
  "send-emergency-email": "dual-cron-or-user",
  "auth-username-login": "login-lookup",
  "track-public-view": "rate-limited-intake",
  "education-lead-rpc": "rate-limited-intake",
  "create-professional-lead": "turnstile-intake",
  "register-community-interest": "turnstile-intake",
  "submit-dpo-request": "turnstile-intake",
  "nominatim-proxy": "rate-limited-intake",
};

const WITHOUT_SERVICE_ROLE = [
  "ci-auth-fixture-session",
  "get-push-config",
  "sitemap",
];

const functionDirs = readdirSync(FUNCTIONS_DIR, { withFileTypes: true })
  .filter((entry) => entry.isDirectory() && !entry.name.startsWith("_"))
  .map((entry) => entry.name)
  .sort();

describe("onda33: capacidade service_role × portão de autorização", () => {
  it("o inventário é completo: 69 funções, 66 classificadas + 3 sem a chave", () => {
    expect(functionDirs).toEqual(
      [...Object.keys(SERVICE_ROLE_GATES), ...WITHOUT_SERVICE_ROLE].sort(),
    );
  });

  it("toda função classificada segura service_role de verdade", () => {
    for (const name of Object.keys(SERVICE_ROLE_GATES)) {
      const source = readFunctionSource(name);
      const viaShared =
        name === "ai-image" || name === "ai-text" || name === "ai-vision"
          ? readFileSync(join(FUNCTIONS_DIR, "_ai", "gateway.ts"), "utf8")
          : name === "nominatim-proxy"
            ? readFileSync(join(FUNCTIONS_DIR, "_shared", "cache.ts"), "utf8")
            : source;
      expect(
        hasServiceRoleCapability(viaShared),
        `${name} deveria segurar service_role`,
      ).toBe(true);
    }
  });

  it("as 3 sem service_role não referenciam a chave nem a fábrica", () => {
    for (const name of WITHOUT_SERVICE_ROLE) {
      expect(hasServiceRoleCapability(readFunctionSource(name)), name).toBe(
        false,
      );
    }
  });

  it("cada função classificada prova o portão da sua classe (chamado, não só importado)", () => {
    for (const [name, gateClass] of Object.entries(SERVICE_ROLE_GATES)) {
      const source = readFunctionSource(name);
      expect(classifyGate(source), name).toBe(gateClass);
    }
  });

  it("o gateway _ai exige usuário antes de entregar o cliente admin", () => {
    const gateway = readFileSync(join(FUNCTIONS_DIR, "_ai", "gateway.ts"), "utf8");
    expect(gateway).toContain("SUPABASE_SERVICE_ROLE_KEY");
    expect(gateway).toMatch(/getUserAndAdmin[\s\S]*?\.auth\.getUser\(/);
  });

  it("send-email e send-push só alcançam o próprio usuário", () => {
    const sendEmail = readFunctionSource("send-email");
    expect(sendEmail).toContain(
      "Email recipient must match authenticated user",
    );
    const sendPush = readFunctionSource("send-push");
    expect(sendPush).toContain("user.id !== userId");
  });

  it("education-lead-rpc grava o lead com campos fixos do servidor", () => {
    const source = readFunctionSource("education-lead-rpc");
    expect(source).toContain('source_channel: "public_directory_form"');
    expect(source).toContain("owner_user_id: null");
    expect(source).toContain('status: "new"');
  });

  it("os detectores mordem: service_role sem portão e portão removido são detectados", () => {
    const ungated =
      'const admin = createClient(url, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY"));';
    expect(hasServiceRoleCapability(ungated)).toBe(true);
    expect(classifyGate(ungated)).toBe(null);

    // Remover o portão nomeado rebaixa a classe — a função sairia da
    // classificação congelada e o teste de classe exata falharia.
    const adminSource = readFunctionSource("admin-get-user");
    expect(classifyGate(adminSource)).toBe("admin");
    expect(
      classifyGate(adminSource.replace(/requireAdmin\(/g, "noop(")),
    ).not.toBe("admin");

    const cronSource = readFunctionSource("auto-dispatch-ride");
    expect(classifyGate(cronSource)).toBe("cron");
    expect(
      classifyGate(cronSource.replace(/requireCronSecret\(/g, "noop(")),
    ).not.toBe("cron");
  });
});
