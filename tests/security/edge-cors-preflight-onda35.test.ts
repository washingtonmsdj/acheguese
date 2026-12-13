import { describe, expect, it } from "vitest";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";

// Onda 35: auditoria de CORS/preflight das Edge Functions — a
// superfície que faltava depois do gateway (onda 32, verify_jwt) e da
// capacidade service_role (onda 33). Ninguém tinha cruzado, função a
// função, COMO cada uma responde ao preflight OPTIONS e de onde saem
// os headers CORS das respostas: o módulo compartilhado
// (_shared/security.ts) é o único emissor de
// Access-Control-Allow-Origin do repo inteiro e resolve a origem por
// allowlist de ambiente (ALLOWED_ORIGINS, casamento exato; origem
// fora da lista vira o literal 'null', nunca '*'), mas isso só
// protege quem de fato passa por ele no preflight.
//
// Resultado da auditoria (69 funções): 33 respondem o preflight
// direto pelo compartilhado (getAllSecurityHeaders/getCorsHeaders na
// janela do OPTIONS), 34 via helper local (responseHeaders,
// getAiCorsHeaders) cuja definição resolve — conferida uma a uma —
// pro mesmo compartilhado, 1 sem OPTIONS por desenho
// (resend-emergency-webhook: webhook Svix servidor-servidor,
// ALLOWED_METHODS = 'POST', requireHttpMethod recusa o resto) e
// exatamente 1 defeito real:
//
// - ci-auth-fixture-session respondia o preflight com
//   `new Response(null, { status: 204 })` PURO — sem nenhum header
//   CORS, divergindo da regra do próprio módulo ("toda Edge Function
//   deve reutilizar este módulo. Não crie CORS '*'") e das outras 67
//   funções. O chamador atual é servidor-servidor (broker de CI), que
//   não faz preflight; mas qualquer chamador de navegador quebraria
//   em silêncio e a divergência ficava invisível sem trava.
//   Correção na raiz (1 arquivo): o preflight passa a responder com
//   getAllSecurityHeaders(ALLOWED_METHODS, req), o mesmo contrato de
//   sitemap/get-push-config.
//
// Provado também: nenhum Access-Control-Allow-Credentials em
// supabase/functions (CORS com credencial + origem refletida não
// existe aqui) e nenhum emissor de Allow-Origin fora do
// compartilhado.

const ROOT = process.cwd();
const FUNCTIONS_DIR = join(ROOT, "supabase", "functions");
const SHARED_SECURITY_PATH = join(FUNCTIONS_DIR, "_shared", "security.ts");

const SHARED_DIRECT = [
  "admin-create-user",
  "admin-get-user",
  "admin-get-user-auth-summary",
  "admin-list-users",
  "admin-privacy-rpc",
  "admin-suspend-profile",
  "admin-verify-profile",
  "auto-dispatch-ride",
  "billing-create-checkout",
  "billing-create-portal",
  "billing-webhook",
  "create-professional-lead",
  "get-push-config",
  "health-check",
  "media-assets",
  "media-assets-cleanup",
  "mobility-create-rpc",
  "mobility-pricing-rpc",
  "nominatim-proxy",
  "process-timeouts",
  "register-community-interest",
  "send-email",
  "send-emergency-email",
  "send-push",
  "sitemap",
  "submit-dpo-request",
  "subscribe-push",
  "territorial-get-tree",
  "territorial-group-admin-rpc",
  "territorial-update-group-visibility",
  "territorial-update-location-visibility",
  "territory-ai-content",
  "unsubscribe-push",
].sort();

const SHARED_VIA_HELPER = [
  "admin-business-rpc",
  "admin-communication-rpc",
  "admin-highlights-rpc",
  "admin-notifications-rpc",
  "admin-pricing-rpc",
  "admin-professional-rpc",
  "admin-role-rpc",
  "admin-rollout-rpc",
  "admin-site-settings-rpc",
  "ai-image",
  "ai-text",
  "ai-vision",
  "auth-username-login",
  "billing-entitlements-rpc",
  "business-network-rpc",
  "business-reviews-rpc",
  "communication-rpc",
  "community-rpc",
  "contact-rpc",
  "delivery-rpc",
  "education-lead-rpc",
  "event-rpc",
  "location-rpc",
  "mobility-rpc",
  "privacy-rpc",
  "professional-credentials-rpc",
  "professional-notifications-rpc",
  "profile-rpc",
  "role-rpc",
  "session-rpc",
  "track-public-view",
  "tryon-generate",
  "user-delete-account",
  "user-export-data",
].sort();

const NO_OPTIONS_BY_DESIGN = ["resend-emergency-webhook"];

function listFunctions(): string[] {
  return readdirSync(FUNCTIONS_DIR)
    .filter((name) => !name.startsWith("_"))
    .filter((name) => statSync(join(FUNCTIONS_DIR, name)).isDirectory())
    .sort();
}

function readTree(dir: string): string {
  let out = "";
  for (const entry of readdirSync(dir)) {
    const full = join(dir, entry);
    if (statSync(full).isDirectory()) out += readTree(full);
    else if (entry.endsWith(".ts")) out += readFileSync(full, "utf8") + "\n";
  }
  return out;
}

function sharedPool(): string {
  let pool = "";
  for (const sub of ["_shared", "_ai"]) {
    pool += readTree(join(FUNCTIONS_DIR, sub));
  }
  return pool;
}

const POOL = sharedPool();

function helperResolvesToShared(name: string, functionSource: string): boolean {
  for (const pool of [functionSource, POOL]) {
    const idx = pool.search(new RegExp(`function ${name}\\b`));
    const arrowIdx = pool.search(new RegExp(`${name}\\s*=\\s*(\\(|[A-Za-z_$])`));
    const start = idx >= 0 ? idx : arrowIdx;
    if (start < 0) continue;
    const body = pool.slice(start, start + 400);
    if (/getAllSecurityHeaders|getCorsHeaders/.test(body)) return true;
  }
  return false;
}

type PreflightClass =
  | "shared-direct"
  | "shared-via-helper"
  | "no-options"
  | "bare"
  | "other";

function classifyPreflight(source: string): PreflightClass {
  const match = source.match(/method\s*===?\s*["']OPTIONS["']/);
  if (!match || match.index === undefined) return "no-options";
  const window = source.slice(match.index, match.index + 400);
  if (/getAllSecurityHeaders|getCorsHeaders/.test(window)) return "shared-direct";
  const helper = window.match(/headers:\s*([A-Za-z_$][\w$]*)\s*\(/);
  if (helper && helperResolvesToShared(helper[1], source)) {
    return "shared-via-helper";
  }
  if (/new Response/.test(window)) return "bare";
  return "other";
}

describe("onda 35 — CORS/preflight das Edge Functions", () => {
  it("o inventário de funções é exatamente o congelado (69)", () => {
    const all = [
      ...SHARED_DIRECT,
      ...SHARED_VIA_HELPER,
      ...NO_OPTIONS_BY_DESIGN,
      "ci-auth-fixture-session",
    ].sort();
    expect(listFunctions()).toEqual(all);
    expect(all.length).toBe(69);
  });

  it("cada função classifica no preflight congelado dela", () => {
    for (const name of SHARED_DIRECT) {
      expect(
        classifyPreflight(readTree(join(FUNCTIONS_DIR, name))),
        name,
      ).toBe("shared-direct");
    }
    for (const name of SHARED_VIA_HELPER) {
      expect(
        classifyPreflight(readTree(join(FUNCTIONS_DIR, name))),
        name,
      ).toBe("shared-via-helper");
    }
    for (const name of NO_OPTIONS_BY_DESIGN) {
      expect(
        classifyPreflight(readTree(join(FUNCTIONS_DIR, name))),
        name,
      ).toBe("no-options");
    }
  });

  it("ci-auth-fixture-session responde o preflight pelo compartilhado (defeito da onda)", () => {
    const source = readTree(join(FUNCTIONS_DIR, "ci-auth-fixture-session"));
    expect(classifyPreflight(source)).toBe("shared-direct");
    expect(source).toContain(
      "headers: getAllSecurityHeaders(ALLOWED_METHODS, req)",
    );
    expect(source).not.toContain(
      'if (req.method === "OPTIONS") {\n    return new Response(null, { status: 204 });',
    );
  });

  it("resend-emergency-webhook é POST-only por desenho (webhook Svix)", () => {
    const source = readTree(join(FUNCTIONS_DIR, "resend-emergency-webhook"));
    expect(source).toContain("const ALLOWED_METHODS = 'POST';");
    expect(source).toContain("requireHttpMethod(req, ['POST'], ALLOWED_METHODS)");
  });

  it("o compartilhado é o ÚNICO emissor de Access-Control-Allow-Origin", () => {
    const emitters: string[] = [];
    const walk = (dir: string) => {
      for (const entry of readdirSync(dir)) {
        const full = join(dir, entry);
        if (statSync(full).isDirectory()) walk(full);
        else if (entry.endsWith(".ts")) {
          const text = readFileSync(full, "utf8");
          const count = (text.match(/Access-Control-Allow-Origin/g) ?? [])
            .length;
          for (let i = 0; i < count; i++) emitters.push(full);
        }
      }
    };
    walk(FUNCTIONS_DIR);
    expect(emitters).toEqual([SHARED_SECURITY_PATH]);
  });

  it("a origem emitida vem da allowlist de ambiente, nunca '*'", () => {
    const shared = readFileSync(SHARED_SECURITY_PATH, "utf8");
    expect(shared).toContain(
      "'Access-Control-Allow-Origin': allowedOrigin,",
    );
    expect(shared).not.toMatch(/Access-Control-Allow-Origin['"]?\s*:\s*['"]\*['"]/);
    // casamento exato contra ALLOWED_ORIGINS; fora da lista vira 'null'
    expect(shared).toContain("Deno.env.get('ALLOWED_ORIGINS')");
    expect(shared).toContain(".includes(origin)");
    expect(shared).toContain("return 'null';");
    // sem credencial em CORS em nenhuma função
    const all = readTree(FUNCTIONS_DIR);
    expect(all).not.toContain("Access-Control-Allow-Credentials");
  });

  it("todas as funções usam os helpers de resposta do compartilhado", () => {
    for (const name of listFunctions()) {
      const source = readTree(join(FUNCTIONS_DIR, name));
      expect(
        /getCorsHeaders|getAllSecurityHeaders|jsonResponse|errorResponse|jsonSecurityResponse/.test(
          source,
        ),
        name,
      ).toBe(true);
    }
  });

  it("os detectores mordem: preflight puro classifica 'bare' e a mutação quebra a classe", () => {
    const synthetic =
      'Deno.serve(async (req) => {\n  if (req.method === "OPTIONS") {\n    return new Response(null, { status: 204 });\n  }\n});';
    expect(classifyPreflight(synthetic)).toBe("bare");

    const real = readTree(join(FUNCTIONS_DIR, "ci-auth-fixture-session"));
    const mutated = real.replace(
      "headers: getAllSecurityHeaders(ALLOWED_METHODS, req)",
      "headers: {}",
    );
    expect(mutated).not.toBe(real);
    expect(classifyPreflight(mutated)).not.toBe("shared-direct");

    const broker = readTree(join(FUNCTIONS_DIR, "community-rpc"));
    const brokerMutated = broker.replace(
      "return getAllSecurityHeaders(ALLOWED_METHODS, req);",
      "return {};",
    );
    expect(brokerMutated).not.toBe(broker);
    expect(classifyPreflight(brokerMutated)).not.toBe("shared-via-helper");
  });
});
