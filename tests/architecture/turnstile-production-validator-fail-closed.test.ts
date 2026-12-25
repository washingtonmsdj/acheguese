import { execFileSync } from "node:child_process";
import { describe, expect, it } from "vitest";

// Gate de producao do Turnstile (build:vercel): chave dummy de teste da
// Cloudflare (1x/2x/3x...) sempre aprova/bloqueia sem desafio real, entao
// em producao ela desliga a protecao com o gate verde. Lixo qualquer e
// valor com aspas tambem passavam; build na Vercel sem VERCEL_ENV
// reconhecido pulava a validacao em silencio.

const GATE = "tools/security/validate-turnstile-production-config.mjs";
// Formato de sitekey real (0x + 20+ chars); valor sintetico, nao e chave.
const VALID_SITE_KEY = "0x4AAAAAAAabcdefgh12345678";
const DUMMY_ALWAYS_PASS = "1x00000000000000000000AA";
const DUMMY_ALWAYS_BLOCK = "2x00000000000000000000AB";
const DUMMY_INTERACTIVE = "3x00000000000000000000FF";

function runGate(env: Record<string, string>): {
  status: number;
  output: string;
} {
  const cleanEnv = { ...process.env };
  for (const name of [
    "VERCEL",
    "VERCEL_ENV",
    "VERCEL_TARGET_ENV",
    "VITE_TURNSTILE_SITE_KEY",
  ]) {
    delete cleanEnv[name];
  }
  try {
    const output = execFileSync("node", [GATE], {
      encoding: "utf8",
      env: { ...cleanEnv, ...env },
    });
    return { status: 0, output };
  } catch (error) {
    const e = error as { status?: number; stdout?: string; stderr?: string };
    return { status: e.status ?? 1, output: `${e.stdout ?? ""}${e.stderr ?? ""}` };
  }
}

const production = (siteKey: string) => ({
  VERCEL: "1",
  VERCEL_ENV: "production",
  VITE_TURNSTILE_SITE_KEY: siteKey,
});

describe("validate-turnstile-production-config fail-closed", () => {
  it("reprova as tres chaves dummy da Cloudflare em producao", () => {
    for (const dummy of [
      DUMMY_ALWAYS_PASS,
      DUMMY_ALWAYS_BLOCK,
      DUMMY_INTERACTIVE,
    ]) {
      const result = runGate(production(dummy));
      expect(result.status).toBe(1);
      expect(result.output).toContain("dummy");
      expect(result.output).not.toContain(dummy);
    }
  });

  it("reprova lixo, placeholder, aspas e espaco interno em producao", () => {
    for (const bad of [
      "x",
      "placeholder-site-key",
      "your_turnstile_site_key_here",
      `"${VALID_SITE_KEY}"`,
      `${VALID_SITE_KEY.slice(0, 10)} ${VALID_SITE_KEY.slice(10)}`,
      "0x4AAAAAAAcurta",
    ]) {
      const result = runGate(production(bad));
      expect(result.status).toBe(1);
      if (bad.length > 3) expect(result.output).not.toContain(bad);
    }
  });

  it("reprova chave ausente ou vazia em producao", () => {
    expect(runGate(production("")).status).toBe(1);
    expect(
      runGate({ VERCEL: "1", VERCEL_ENV: "production" }).status,
    ).toBe(1);
  });

  it("aceita sitekey com formato real em producao (trim como o app)", () => {
    expect(runGate(production(VALID_SITE_KEY)).status).toBe(0);
    expect(runGate(production(`  ${VALID_SITE_KEY}  `)).status).toBe(0);
  });

  it("VERCEL_TARGET_ENV=production tambem exige chave real", () => {
    const result = runGate({
      VERCEL: "1",
      VERCEL_ENV: "preview",
      VERCEL_TARGET_ENV: "production",
      VITE_TURNSTILE_SITE_KEY: DUMMY_ALWAYS_PASS,
    });
    expect(result.status).toBe(1);
  });

  it("build na Vercel sem ambiente reconhecido reprova em vez de pular", () => {
    expect(
      runGate({ VERCEL: "1", VITE_TURNSTILE_SITE_KEY: VALID_SITE_KEY })
        .status,
    ).toBe(1);
    expect(
      runGate({
        VERCEL: "1",
        VERCEL_ENV: "prod",
        VITE_TURNSTILE_SITE_KEY: VALID_SITE_KEY,
      }).status,
    ).toBe(1);
  });

  it("preview, development e local seguem pulando (dummy legitimo)", () => {
    for (const env of [
      { VERCEL: "1", VERCEL_ENV: "preview" },
      { VERCEL: "1", VERCEL_ENV: "development" },
      {},
    ]) {
      const result = runGate({
        ...env,
        VITE_TURNSTILE_SITE_KEY: DUMMY_ALWAYS_PASS,
      });
      expect(result.status).toBe(0);
    }
  });
});
