import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

const root = process.cwd();
const read = (path: string) => readFileSync(resolve(root, path), "utf8");

describe("credential-bearing fetches fail closed (onda 7)", () => {
  const territory = read("supabase/functions/territory-ai-content/index.ts");
  const gateway = read("supabase/functions/_ai/gateway.ts");
  const securityStore = read("api/_shared/securityStore.ts");
  const githubCleanup = read("tools/github/cleanup-merged-branches.mjs");
  const hibpTool = read("tools/security/supabase-auth-hibp.mjs");

  it("territory-ai-content uses the shared gateway, with no duplicated URL or key handling", () => {
    expect(territory).toContain("callAiGateway");
    expect(territory).not.toContain("ai.gateway.lovable.dev");
    expect(territory).not.toContain("LOVABLE_API_KEY");
    // Limites mais apertados da função preservados na migração.
    expect(territory).toContain("timeoutMs: 60_000");
    expect(territory).toContain("maxResponseBytes: 1024 * 1024");
    // Contrato de erro preservado.
    expect(territory).toContain('"AI rate limit exceeded"');
    expect(territory).toContain('"AI workspace requires funds"');
  });

  it("gateway validates caller limits before any fetch", () => {
    expect(gateway).toContain("resolvePositiveLimit");
    expect(gateway).toContain("Number.isFinite(value)");
    expect(gateway).toContain("fetchWithoutRedirect");
    expect(gateway).toContain("readResponseTextWithLimit(resp, maxResponseBytes)");
  });

  it("redis store refuses redirects, non-https env URLs and oversized bodies", () => {
    expect(securityStore).toContain("redirect: 'error'");
    expect(securityStore).toContain("AbortSignal.timeout(REDIS_TIMEOUT_MS)");
    expect(securityStore).toContain("url.protocol !== 'https:'");
    expect(securityStore).toContain("REDIS_MAX_RESPONSE_BYTES");
  });

  it("CI tools with tokens refuse redirects and time out", () => {
    expect(githubCleanup).toContain('redirect: "error"');
    expect(githubCleanup).toContain("AbortSignal.timeout(30_000)");
    expect(hibpTool).toContain("redirect: 'error'");
    expect(hibpTool).toContain("AbortSignal.timeout(30_000)");
  });
});
