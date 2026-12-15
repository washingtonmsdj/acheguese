import { describe, expect, it } from "vitest";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";

const ROOT = process.cwd();
const SECURITY = join(ROOT, "supabase", "functions", "_shared", "security.ts");
const ADMIN_AUTH = join(ROOT, "supabase", "functions", "_shared", "adminAuth.ts");
const CLEANUP = join(ROOT, "supabase", "functions", "media-assets-cleanup", "index.ts");
const FUNCTIONS_DIR = join(ROOT, "supabase", "functions");

describe("edge audit IP normalization", () => {
  it("keeps one trusted client IP precedence contract in the shared security helper", () => {
    const source = readFileSync(SECURITY, "utf8");

    expect(source).toContain("export function getTrustedClientIp");
    expect(source).toContain("cf-connecting-ip");
    // Sem fallback para header que o cliente escreve: x-real-ip e
    // x-forwarded-for só aparecem no comentário da fronteira de
    // confiança, nunca como leitura de header.
    expect(source).not.toContain("headers.get('x-real-ip')");
    expect(source).not.toContain("headers.get('x-forwarded-for')");
    expect(source).toContain(
      "return normalizeSingleIpAddress(req.headers.get('cf-connecting-ip'));",
    );
  });

  it("uses the trusted helper for admin auth audit metadata without changing authorization", () => {
    const source = readFileSync(ADMIN_AUTH, "utf8");

    expect(source).toContain("getTrustedClientIp");
    expect(source).toContain("const ip = getTrustedClientIp(req)");
    expect(source).toContain("...(ip ? { ip } : {})");
    expect(source).not.toContain("getAuditInfo");
    expect(source).toContain("supabase.auth.getUser(token)");
    expect(source).toContain("supabase.rpc('get_user_roles'");
    expect(source).toContain("_user_id: user.id");
    expect(source).not.toContain(".from('user_roles')");
  });

  it("uses the shared fail-closed helper for cleanup audit events", () => {
    const source = readFileSync(CLEANUP, "utf8");

    expect(source).toContain("getTrustedClientIp(req)");
    expect(source).toContain("ip: getAuditIp(req)");
    expect(source).not.toContain("...getAuditInfo(req)");
    expect(source).toContain("requireCronSecret(req, ALLOWED_METHODS)");
  });

  it("no Edge Function reads client-IP headers outside the shared helper", () => {
    const offenders: string[] = [];
    const walk = (dir: string) => {
      for (const entry of readdirSync(dir)) {
        const full = join(dir, entry);
        if (statSync(full).isDirectory()) walk(full);
        else if (entry.endsWith(".ts")) {
          const text = readFileSync(full, "utf8");
          if (/headers\.get\(["'](cf-connecting-ip|x-real-ip|x-forwarded-for)["']\)/.test(text)) {
            offenders.push(full.slice(ROOT.length + 1));
          }
        }
      }
    };
    walk(FUNCTIONS_DIR);
    expect(offenders).toEqual(["supabase/functions/_shared/security.ts"]);
  });
});
