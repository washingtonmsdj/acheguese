import { describe, expect, it } from "vitest";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

const ROOT = process.cwd();
const PREFLIGHT = join(
  ROOT,
  "tools",
  "security",
  "supabase-edge-secrets-preflight.mjs",
);
const DEPLOY_VERIFY = join(
  ROOT,
  "tools",
  "release",
  "verify-deploy-ready.mjs",
);
const PUSH_CONFIG = join(
  ROOT,
  "supabase",
  "functions",
  "get-push-config",
  "index.ts",
);
const NOMINATIM = join(
  ROOT,
  "supabase",
  "functions",
  "nominatim-proxy",
  "index.ts",
);
const TERRITORY_AI = join(
  ROOT,
  "supabase",
  "functions",
  "territory-ai-content",
  "index.ts",
);
const AI_GATEWAY = join(ROOT, "supabase", "functions", "_ai", "gateway.ts");
const CRON_FUNCTIONS = [
  "media-assets-cleanup",
  "send-emergency-email",
  "process-timeouts",
  "auto-dispatch-ride",
] as const;

function requiredEnvNames(source: string): string[] {
  return [...source.matchAll(/getRequiredEnv\(['\"]([^'\"]+)['\"]\)/g)]
    .map((match) => match[1])
    .filter((name): name is string => Boolean(name));
}

function preflightBlock(preflight: string, slug: string): string {
  return (
    preflight.match(
      new RegExp(`'${slug}': Object\\.freeze\\(\\[([\\s\\S]*?)\\]\\)`),
    )?.[1] ?? ""
  );
}

describe("Supabase Edge secrets preflight", () => {
  it("keeps Edge-only secrets out of the Vercel build environment gate", () => {
    const deployVerify = readFileSync(DEPLOY_VERIFY, "utf8");

    expect(deployVerify).toContain("REQUIRED_VERCEL_ENV_VARS");
    expect(deployVerify).toContain('fail(`${envVar} ausente`)');
    expect(deployVerify).toContain(
      "supabase-edge-secrets-preflight.mjs --function <slug> --json",
    );

    for (const edgeOnlySecret of [
      "SUPABASE_SERVICE_ROLE_KEY",
      "STRIPE_SECRET_KEY",
      "STRIPE_WEBHOOK_SECRET",
      "RESEND_API_KEY",
      "FIREBASE_PROJECT_ID",
      "FIREBASE_SERVICE_ACCOUNT",
      "LOVABLE_API_KEY",
      "REPLICATE_API_TOKEN",
      "TRYON_REPLICATE_MODEL_VERSION",
      "VAPID_PUBLIC_KEY",
      "NOMINATIM_BASE_URL",
      "CRON_SECRET",
      "ALLOWED_ORIGINS",
    ]) {
      expect(deployVerify).not.toContain(`'${edgeOnlySecret}'`);
    }
  });

  it("delegates secret listing to the official CLI and never calls the raw secrets API", () => {
    const source = readFileSync(PREFLIGHT, "utf8");

    expect(source).toContain("execFileSync(");
    expect(source).toContain("'supabase'");
    expect(source).toContain("['secrets', 'list', '--project-ref', projectRef, '--output', 'json']");
    expect(source).toContain("SUPABASE_ACCESS_TOKEN: accessToken");
    expect(source).toContain("stdio: ['ignore', 'pipe', 'pipe']");
    expect(source).toContain("NAME + DIGEST");
    expect(source).not.toContain("api.supabase.com");
    expect(source).not.toMatch(/\bfetch\s*\(/);
    expect(source).not.toContain("entry.value");
    expect(source).not.toContain("error.stdout");
    expect(source).not.toContain("error.stderr");
    expect(source).not.toContain("shell:");
  });

  it("keeps public VAPID configuration optional while requiring origin policy", () => {
    const preflight = readFileSync(PREFLIGHT, "utf8");
    const functionSource = readFileSync(PUSH_CONFIG, "utf8");
    const required = requiredEnvNames(functionSource);
    const block = preflight.match(
      /'get-push-config': Object\.freeze\(\[([\s\S]*?)\]\)/,
    )?.[1] ?? "";

    expect(required).toEqual([]);
    expect(functionSource).toContain("LEGACY_PUBLIC_VAPID_KEY");
    expect(block).toContain("'ALLOWED_ORIGINS'");
    expect(block).not.toContain("'VAPID_PUBLIC_KEY'");
  });

  it("keeps Nominatim public protocol overrides optional while requiring origin policy", () => {
    const preflight = readFileSync(PREFLIGHT, "utf8");
    const functionSource = readFileSync(NOMINATIM, "utf8");
    const required = requiredEnvNames(functionSource);
    const block = preflight.match(
      /'nominatim-proxy': Object\.freeze\(\[([\s\S]*?)\]\)/,
    )?.[1] ?? "";

    expect(required).toEqual([]);
    expect(functionSource).toContain("function envOrDefault(");
    expect(block).toContain("'ALLOWED_ORIGINS'");
    expect(block).not.toContain("'NOMINATIM_BASE_URL'");
    expect(block).not.toContain("'NOMINATIM_USER_AGENT'");
  });

  it("covers every verify-jwt-disabled cron mutation that requires CRON_SECRET", () => {
    const preflight = readFileSync(PREFLIGHT, "utf8");

    for (const slug of CRON_FUNCTIONS) {
      const functionSource = readFileSync(
        join(ROOT, "supabase", "functions", slug, "index.ts"),
        "utf8",
      );

      expect(functionSource).toContain("requireCronSecret");
      expect(preflight).toContain(`'${slug}': Object.freeze([`);

      const block = preflight.match(
        new RegExp(`'${slug}': Object\\.freeze\\(\\[([\\s\\S]*?)\\]\\)`),
      )?.[1] ?? "";
      expect(block).toContain("'CRON_SECRET'");
      expect(block).toContain("'ALLOWED_ORIGINS'");
    }
  });

  it("blocks autonomous emergency dispatch unless provider secrets are present", () => {
    const preflight = readFileSync(PREFLIGHT, "utf8");
    const block = preflight.match(
      /'send-emergency-email': Object\.freeze\(\[([\s\S]*?)\]\)/,
    )?.[1] ?? "";

    for (const secret of [
      "'CRON_SECRET'",
      "'ALLOWED_ORIGINS'",
      "'RESEND_API_KEY'",
      "'EMAIL_FROM_DOMAIN'",
      "'EMAIL_FROM_NAME'",
    ]) {
      expect(block).toContain(secret);
    }
  });

  it("blocks territory AI rollout unless its provider key and origin policy are configured", () => {
    const preflight = readFileSync(PREFLIGHT, "utf8");
    const functionSource = readFileSync(TERRITORY_AI, "utf8");
    const gatewaySource = readFileSync(AI_GATEWAY, "utf8");

    // A chave mora no gateway compartilhado (SSOT), não na função: ela só
    // importa callAiGateway e não pode voltar a ler a credencial direto.
    expect(functionSource).toContain(
      'import { callAiGateway } from "../_ai/gateway.ts"',
    );
    expect(functionSource).not.toContain("LOVABLE_API_KEY");
    expect(gatewaySource).toContain('Deno.env.get("LOVABLE_API_KEY")');
    expect(functionSource).toContain("isOriginAllowed");
    expect(functionSource).toContain("requireAdmin");

    const block = preflightBlock(preflight, "territory-ai-content");
    expect(block).toContain("'LOVABLE_API_KEY'");
    expect(block).toContain("'ALLOWED_ORIGINS'");
  });

  it("covers every function that consumes the shared AI gateway", () => {
    const preflight = readFileSync(PREFLIGHT, "utf8");
    const functionsDir = join(ROOT, "supabase", "functions");
    const consumers = readdirSync(functionsDir, { withFileTypes: true })
      .filter((entry) => entry.isDirectory() && !entry.name.startsWith("_"))
      .map((entry) => entry.name)
      .filter((slug) => {
        const indexPath = join(functionsDir, slug, "index.ts");
        if (!existsSync(indexPath)) return false;
        const source = readFileSync(indexPath, "utf8");
        return (
          source.includes('from "../_ai/gateway.ts"') &&
          source.includes("callAiGateway")
        );
      })
      .sort();

    // Consumidor novo do gateway sem entrada no preflight reprova aqui.
    expect(consumers).toEqual([
      "ai-image",
      "ai-text",
      "ai-vision",
      "territory-ai-content",
    ]);

    for (const slug of consumers) {
      const block = preflightBlock(preflight, slug);
      expect(block, slug).toContain("'LOVABLE_API_KEY'");
      expect(block, slug).toContain("'ALLOWED_ORIGINS'");
    }
  });

  it("fails closed when required configuration or CLI access is missing", () => {
    const source = readFileSync(PREFLIGHT, "utf8");

    expect(source).toContain("ready: missing.length === 0");
    expect(source).toContain("if (!status.ready) process.exitCode = 1");
    expect(source).toContain("EDGE_SECRETS_PREFLIGHT_BLOCKED");
    expect(source).toContain("Falha ao executar `supabase secrets list`");
    expect(source).toContain(
      "node tools/security/supabase-edge-secrets-preflight.mjs",
    );
    expect(source).not.toContain("scripts/security/");
  });
});
