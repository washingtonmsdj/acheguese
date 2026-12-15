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


function runGateFiles(contents: string[]): { status: number; output: string } {
  const dir = mkdtempSync(join(tmpdir(), "env-production-gate-multi-"));
  const files = contents.map((content, index) => {
    const file = join(dir, `.env.${index}`);
    writeFileSync(file, content, "utf8");
    return file;
  });
  try {
    const output = execFileSync("node", [GATE, ...files], { encoding: "utf8" });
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

  it("reprova chaves sensiveis fora da lista antiga", () => {
    for (const line of [
      'FIREBASE_SERVICE_ACCOUNT={"type":"service_account"}',
      "WEBHOOK_SIGNING_KEY=fakefakefake123456",
      "ENCRYPTION_KEY=fakefakefake123456",
      "stripe_secret_key=fakefakefake",
    ]) {
      expect(runGate(`${line}\n`).status, line.split("=")[0]).toBe(1);
    }
  });

  it("reprova URL com credencial em qualquer scheme", () => {
    for (const line of [
      "REDIS_URL=redis://:fake-pass@host:6379",
      "SOME_URL=https://user:fake-pass@host/x",
    ]) {
      const result = runGate(`${line}\n`);
      expect(result.status, line.split("=")[0]).toBe(1);
      expect(result.output).not.toContain("fake-pass");
    }
  });

  it("placeholder solto nao desculpa segredo real nem comentario inline", () => {
    expect(
      runGate("STRIPE_SECRET_KEY=sk_live_exampleFAKEFAKE123\n").status,
    ).toBe(1);
    expect(runGate("STRIPE_SECRET_KEY=fakefake # placeholder\n").status).toBe(1);
  });

  it("aceita chave publica preenchida e placeholder delimitado", () => {
    const result = runGate(
      [
        "VAPID_PUBLIC_KEY=fake-public-key-value",
        "RESEND_API_KEY=your_resend_api_key_here",
        "FROM_EMAIL=contato@example.com",
      ].join("\n"),
    );
    expect(result.status).toBe(0);
  });

  it("valida todos os arquivos passados como argumentos", () => {
    const ok = runGateFiles([
      "VITE_AUTH_GOOGLE_ENABLED=true\n",
      "STRIPE_SECRET_KEY=your_stripe_secret_here\n",
    ]);
    expect(ok.status).toBe(0);
    expect(ok.output.match(/PASS:/g)).toHaveLength(2);

    const badSecond = runGateFiles([
      "VITE_AUTH_GOOGLE_ENABLED=true\n",
      "ENCRYPTION_KEY=fakefakefake123456\n",
    ]);
    expect(badSecond.status).toBe(1);
    expect(badSecond.output).toContain("ENCRYPTION_KEY");
    expect(badSecond.output).not.toContain("fakefakefake123456");
  });
});
