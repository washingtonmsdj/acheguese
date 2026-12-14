import { execFileSync } from "node:child_process";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const GATE = "tools/security/validate-env-production-placeholders.mjs";

function runGate(content: string): { status: number; output: string } {
  const dir = mkdtempSync(join(tmpdir(), "env-production-gate-"));
  const file = join(dir, ".env.production");
  writeFileSync(file, content, "utf8");
  try {
    const output = execFileSync("node", [GATE, file], { encoding: "utf8" });
    return { status: 0, output };
  } catch (error) {
    const e = error as { status?: number; stdout?: string; stderr?: string };
    return { status: e.status ?? 1, output: `${e.stdout ?? ""}${e.stderr ?? ""}` };
  }
}

describe(".env.production placeholder gate", () => {
  it("aceita config publica e placeholders", () => {
    const result = runGate(
      [
        "VITE_AUTH_GOOGLE_ENABLED=true",
        "VITE_SUPABASE_PUBLISHABLE_KEY=sb_publishable_your_key_here",
        "VITE_TURNSTILE_SITE_KEY=",
        "SUPABASE_SERVICE_ROLE_KEY=",
        "STRIPE_SECRET_KEY=your_stripe_secret_here",
      ].join("\n"),
    );
    expect(result.status).toBe(0);
  });

  it("reprova segredo preenchido sem imprimir o valor", () => {
    const fakeSecret = "sb_secret_FAKEFAKEFAKE123456";
    const result = runGate(`SUPABASE_SERVICE_ROLE_KEY=${fakeSecret}\n`);
    expect(result.status).toBe(1);
    expect(result.output).toContain("SUPABASE_SERVICE_ROLE_KEY");
    expect(result.output).not.toContain(fakeSecret);
  });

  it("reprova connection string com senha", () => {
    const result = runGate("DATABASE_URL=postgresql://user:fake-pass@host/db\n");
    expect(result.status).toBe(1);
    expect(result.output).not.toContain("fake-pass");
  });
});
