import { describe, expect, it } from "vitest";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";

// Onda 36: auditoria de rate limit de perímetro das Edge Functions —
// a superfície que faltava depois do gateway (onda 32, verify_jwt),
// da capacidade service_role (onda 33) e do CORS/preflight (onda
// 35). Ninguém tinha cruzado, função a função, SE cada uma passa
// pelo rateLimitMiddleware do módulo compartilhado
// (_shared/security.ts), COM QUAIS parâmetros (limite/janela) e se
// a resposta 429 é de fato devolvida (chamar e ignorar o retorno
// seria o mesmo que não ter limite).
//
// Resultado da auditoria (69 funções à época; 70 com driver-document-upload): todas chamam o middleware
// exatamente 1 vez, com o retorno devolvido no ato
// (`if (x) return x`), e exatamente 1 defeito real:
//
// - resend-emergency-webhook era a ÚNICA função sem nenhum rate
//   limit de perímetro. É webhook Svix servidor-servidor com
//   assinatura verificada e POST-only — mas a função irmã de
//   webhook com assinatura, billing-webhook (Stripe), passa pelo
//   middleware com 600/60s ANTES de validar a assinatura: o
//   perímetro existe justamente pra custar caro o flood que nem
//   chega à verificação. Sem ele, cada tentativa forjada pagava só
//   o custo da verificação Svix + leitura do corpo (256 KB) sem
//   nenhum contador. Correção na raiz (1 arquivo): a função passa
//   pelo middleware com os mesmos 600/60_000 do billing-webhook,
//   na mesma posição (depois do requireHttpMethod, antes de ler os
//   headers de assinatura).
//
// Desenho do módulo (corrigido depois desta onda): o perímetro é
// compartilhado como módulo/política, mas o balde é por função +
// limite + janela + IP. O desenho anterior — um contador único por
// IP — fazia os limiares heterogêneos colidirem na primeira janela
// aberta (3 requisições genéricas trancariam a exclusão de conta
// por 24h; uma janela de 24h aberta bloquearia o IP após 60
// contagens). A prova de comportamento está em
// edge-rate-limit-scope.test.ts.
// - O identificador sai só de cf-connecting-ip (header que a borda
//   sobrescreve; x-real-ip/x-forwarded-for são texto do cliente e
//   não são fallback — docs/contracts/client-ip-trust-boundary.md),
//   validado por regex de IP; sem IP válido, todos caem no balde
//   compartilhado 'unknown' (fail-closed: anônimo não ganha chave
//   própria). User-Agent NÃO participa da chave (é controlável
//   pelo cliente e a rotação contornaria o contador).
// - checkRateLimit falha FECHADO: esgotadas as 5 tentativas de
//   commit atômico no Deno KV, devolve allowed:false; o fallback
//   em memória é por instância e tem teto de cardinalidade.
// - Segunda camada (por usuário/ação, além do perímetro): 4
//   funções — send-email, send-emergency-email,
//   territory-ai-content e auth-username-login (por username,
//   contra força bruta distribuída) — congeladas nesta spec.

const ROOT = process.cwd();
const FUNCTIONS_DIR = join(ROOT, "supabase", "functions");
const SHARED_SECURITY_PATH = join(FUNCTIONS_DIR, "_shared", "security.ts");
const AI_GUARDS_PATH = join(FUNCTIONS_DIR, "_ai", "requestGuards.ts");

// [limite, janelaMs] resolvidos por função (constantes locais e
// AI_RATE_LIMITS resolvidos na fonte). resend-emergency-webhook =
// o valor da correção desta onda (600/60s, o do webhook irmão).
const EXPECTED_LIMITS: Record<string, [number, number]> = {
  "admin-business-rpc": [80, 60_000],
  "admin-communication-rpc": [60, 60_000],
  "admin-create-user": [10, 60_000],
  "admin-get-user": [200, 60_000],
  "admin-get-user-auth-summary": [200, 60_000],
  "admin-highlights-rpc": [80, 60_000],
  "admin-list-users": [100, 60_000],
  "admin-notifications-rpc": [100, 60_000],
  "admin-pricing-rpc": [60, 60_000],
  "admin-privacy-rpc": [120, 60_000],
  "admin-professional-rpc": [80, 60_000],
  "admin-role-rpc": [60, 60_000],
  "admin-rollout-rpc": [60, 60_000],
  "admin-site-settings-rpc": [80, 60_000],
  "admin-suspend-profile": [20, 60_000],
  "admin-verify-profile": [30, 60_000],
  "ai-image": [10, 60_000],
  "ai-text": [30, 60_000],
  "ai-vision": [20, 60_000],
  "auth-username-login": [8, 60_000],
  "auto-dispatch-ride": [30, 60_000],
  "billing-create-checkout": [20, 60_000],
  "billing-create-portal": [30, 60_000],
  "billing-entitlements-rpc": [120, 60_000],
  "billing-webhook": [600, 60_000],
  "business-network-rpc": [30, 60_000],
  "business-reviews-rpc": [120, 60_000],
  "ci-auth-fixture-session": [12, 60_000],
  "communication-rpc": [100, 60_000],
  "community-rpc": [120, 60_000],
  "contact-rpc": [60, 60_000],
  "create-professional-lead": [5, 60_000],
  "delivery-rpc": [120, 60_000],
  "driver-document-upload": [20, 60_000],
  "education-lead-rpc": [8, 60_000],
  "event-rpc": [120, 60_000],
  "get-push-config": [100, 60_000],
  "health-check": [30, 60_000],
  "location-rpc": [60, 60_000],
  "media-assets": [20, 60_000],
  "media-assets-cleanup": [4, 60_000],
  "mobility-create-rpc": [30, 60_000],
  "mobility-pricing-rpc": [60, 60_000],
  "mobility-rpc": [120, 60_000],
  "nominatim-proxy": [60, 60_000],
  "privacy-rpc": [120, 60_000],
  "process-timeouts": [30, 60_000],
  "professional-credentials-rpc": [30, 60_000],
  "professional-notifications-rpc": [120, 60_000],
  "profile-rpc": [60, 60_000],
  "register-community-interest": [5, 60_000],
  "resend-emergency-webhook": [600, 60_000],
  "role-rpc": [120, 60_000],
  "send-email": [50, 60_000],
  "send-emergency-email": [100, 60_000],
  "send-push": [100, 60_000],
  "session-rpc": [120, 60_000],
  "sitemap": [120, 60_000],
  "submit-dpo-request": [5, 3_600_000],
  "subscribe-push": [10, 60_000],
  "territorial-get-tree": [60, 60_000],
  "territorial-group-admin-rpc": [80, 60_000],
  "territorial-update-group-visibility": [100, 60_000],
  "territorial-update-location-visibility": [100, 60_000],
  "territory-ai-content": [120, 60_000],
  "track-public-view": [120, 60_000],
  "tryon-generate": [5, 60_000],
  "unsubscribe-push": [10, 60_000],
  "user-delete-account": [3, 86_400_000],
  "user-export-data": [5, 3_600_000],
};

function listFunctions(): string[] {
  return readdirSync(FUNCTIONS_DIR)
    .filter((name) => !name.startsWith("_"))
    .filter((name) => statSync(join(FUNCTIONS_DIR, name)).isDirectory())
    .sort();
}

function readFunctionSource(name: string): string {
  const dir = join(FUNCTIONS_DIR, name);
  const files: string[] = [];
  const walk = (d: string) => {
    for (const entry of readdirSync(d)) {
      const p = join(d, entry);
      if (statSync(p).isDirectory()) walk(p);
      else if (entry.endsWith(".ts")) files.push(p);
    }
  };
  walk(dir);
  return files.sort().map((f) => readFileSync(f, "utf8")).join("\n");
}

function parseAiLimits(): Record<string, { maxRequests: number; windowMs: number }> {
  const src = readFileSync(AI_GUARDS_PATH, "utf8");
  const out: Record<string, { maxRequests: number; windowMs: number }> = {};
  const re = /(\w+):\s*\{\s*maxRequests:\s*([0-9_]+),\s*windowMs:\s*([0-9_]+)\s*\}/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(src)) !== null) {
    out[m[1]] = {
      maxRequests: Number(m[2].replace(/_/g, "")),
      windowMs: Number(m[3].replace(/_/g, "")),
    };
  }
  return out;
}

function evalNumericExpr(
  expr: string,
  source: string,
  aiLimits: Record<string, { maxRequests: number; windowMs: number }>,
): number | null {
  const e = expr.trim();
  const ai = e.match(/^AI_RATE_LIMITS\.(\w+)\.(maxRequests|windowMs)$/);
  if (ai) return aiLimits[ai[1]]?.[ai[2] as "maxRequests" | "windowMs"] ?? null;
  const clean = e.replace(/_/g, "");
  if (/^[0-9]+(\s*\*\s*[0-9]+)*$/.test(clean)) {
    return clean.split("*").reduce((acc, p) => acc * Number(p.trim()), 1);
  }
  const constMatch = source.match(
    new RegExp(`const ${e.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")} = ([0-9_]+(?:\\s*\\*\\s*[0-9_]+)*);`),
  );
  if (constMatch) {
    return constMatch[1]
      .replace(/_/g, "")
      .split("*")
      .reduce((acc, p) => acc * Number(p.trim()), 1);
  }
  return null;
}

type Classified = {
  varName: string;
  limit: number | null;
  windowMs: number | null;
  enforced: boolean;
  callIndex: number;
} | null;

function classify(
  source: string,
  aiLimits: Record<string, { maxRequests: number; windowMs: number }>,
): { calls: number; first: Classified } {
  const callCount = (source.match(/rateLimitMiddleware\(/g) ?? []).length;
  const m = source.match(/const (\w+) = await rateLimitMiddleware\(([\s\S]*?)\)\s*;?/);
  if (!m) return { calls: callCount, first: null };
  const args = m[2].split(",").map((a) => a.trim()).filter((a) => a.length > 0);
  const after = source.slice((m.index ?? 0) + m[0].length, (m.index ?? 0) + m[0].length + 200);
  return {
    calls: callCount,
    first: {
      varName: m[1],
      limit: args.length > 1 ? evalNumericExpr(args[1], source, aiLimits) : null,
      windowMs: args.length > 2 ? evalNumericExpr(args[2], source, aiLimits) : null,
      enforced: after.includes(`if (${m[1]}) return ${m[1]}`),
      callIndex: m.index ?? -1,
    },
  };
}

describe("onda 36 — rate limit de perímetro das Edge Functions", () => {
  const aiLimits = parseAiLimits();
  const functions = listFunctions();
  const sources = new Map(functions.map((f) => [f, readFunctionSource(f)]));

  it("inventário exato: 70 funções", () => {
    expect(functions).toEqual(Object.keys(EXPECTED_LIMITS).sort());
    expect(functions).toHaveLength(70);
  });

  it("toda função chama o rateLimitMiddleware exatamente 1 vez, com limite/janela congelados", () => {
    for (const f of functions) {
      const { calls, first } = classify(sources.get(f)!, aiLimits);
      expect(calls, f).toBe(1);
      expect(first, f).not.toBeNull();
      expect([first!.limit, first!.windowMs], f).toEqual(EXPECTED_LIMITS[f]);
    }
  });

  it("toda chamada é aplicada: a resposta 429 é devolvida no ato", () => {
    for (const f of functions) {
      const { first } = classify(sources.get(f)!, aiLimits);
      expect(first?.enforced, f).toBe(true);
    }
  });

  it("defeito corrigido: resend-emergency-webhook tem perímetro 600/60s antes da assinatura", () => {
    const src = sources.get("resend-emergency-webhook")!;
    expect(src).toContain("rateLimitMiddleware");
    const { first } = classify(src, aiLimits);
    expect([first?.limit, first?.windowMs]).toEqual([600, 60_000]);
    const methodIdx = src.indexOf("requireHttpMethod(req");
    const svixIdx = src.indexOf("svix-id");
    expect(first!.callIndex).toBeGreaterThan(methodIdx);
    expect(first!.callIndex).toBeLessThan(svixIdx);
    // o irmão de webhook com assinatura declara o mesmo perímetro
    const billing = classify(sources.get("billing-webhook")!, aiLimits);
    expect([billing.first?.limit, billing.first?.windowMs]).toEqual([600, 60_000]);
  });

  it("módulo compartilhado: balde por função, identificador confiável, fail-closed", () => {
    const shared = readFileSync(SHARED_SECURITY_PATH, "utf8");
    // balde = função + limite + janela + IP (sem colisão entre limiares)
    expect(shared).toContain("const kvKey = ['ratelimit', identifier];");
    expect(shared).toContain(
      "`perimeter:${scope}:${maxRequests}:${windowMs}:${identifier}`",
    );
    expect(shared).toContain("Rate limit de perimetro compartilhado");
    // identificador: só cf-connecting-ip validado, regex, fallback 'unknown'
    expect(shared).toContain("req.headers.get('cf-connecting-ip')");
    expect(shared).not.toContain("headers.get('x-forwarded-for')");
    expect(shared).not.toContain("headers.get('x-real-ip')");
    expect(shared).toContain("return 'unknown';");
    // IPv6 agregado no /64: rotacionar host nao cria balde novo
    expect(shared).toContain("::/64");
    // User-Agent fora da chave
    const identifierBody = shared.slice(
      shared.indexOf("function getRateLimitIdentifier"),
      shared.indexOf("export async function rateLimitMiddleware"),
    );
    expect(identifierBody).not.toContain("user-agent");
    // fail-closed após as tentativas de commit atômico
    expect(shared).toContain("const MAX_KV_COMMIT_ATTEMPTS = 5;");
    expect(shared).toContain("return { allowed: false, remaining: 0, resetAt: now + windowMs };");
    // 429 com Retry-After e headers X-RateLimit-*
    expect(shared).toContain("status: 429");
    expect(shared).toContain("'Retry-After': String(retryAfter)");
    expect(shared).toContain("'X-RateLimit-Limit': String(");
  });

  it("segunda camada por usuário/ação: exatamente 4 funções, chaves e valores congelados", () => {
    const withInner: string[] = [];
    for (const f of functions) {
      const src = sources.get(f)!;
      const inner = (src.match(/checkRateLimit\(/g) ?? []).length;
      if (inner > 0) withInner.push(f);
    }
    expect(withInner.sort()).toEqual(
      [
        "auth-username-login",
        "send-email",
        "send-emergency-email",
        "territory-ai-content",
      ].sort(),
    );
    expect(sources.get("auth-username-login")).toContain(
      "`auth-username-login:username:${username}`",
    );
    expect(sources.get("auth-username-login")).toContain(
      "const USERNAME_MAX_ATTEMPTS = 20;",
    );
    expect(sources.get("auth-username-login")).toContain(
      "const USERNAME_WINDOW_MS = 15 * 60_000;",
    );
    expect(sources.get("send-email")).toContain(
      "checkRateLimit(`send-email:user:${user.id}`, 10, 60_000)",
    );
    expect(sources.get("send-emergency-email")).toContain("`emergency-email:${userId}`");
    expect(sources.get("send-emergency-email")).toContain("5 * 60 * 1000");
    expect(sources.get("territory-ai-content")).toContain(
      "`territory-ai:${action}:${auth.userId}`",
    );
  });

  it("os detectores mordem: sem middleware classifica null; mutações quebram o congelado", () => {
    const synthetic = "export default { async fetch(req: Request) { return new Response('ok'); } }";
    expect(classify(synthetic, aiLimits).first).toBeNull();

    const resend = sources.get("resend-emergency-webhook")!;
    const resendSem = resend.replace(/const \w+ = await rateLimitMiddleware\([\s\S]*?\);?/, "");
    expect(classify(resendSem, aiLimits).first).toBeNull();

    const billing = sources.get("billing-webhook")!;
    const billingMut = billing.replace("rateLimitMiddleware(req, 600, 60000)", "rateLimitMiddleware(req, 60, 60000)");
    expect(classify(billingMut, aiLimits).first?.limit).toBe(60);
    expect(classify(billingMut, aiLimits).first?.limit).not.toBe(EXPECTED_LIMITS["billing-webhook"][0]);

    const login = sources.get("auth-username-login")!;
    const loginSemReturn = login.replace(
      "if (rateLimitResponse) return rateLimitResponse;",
      "",
    );
    expect(classify(loginSemReturn, aiLimits).first?.enforced).toBe(false);
  });
});
