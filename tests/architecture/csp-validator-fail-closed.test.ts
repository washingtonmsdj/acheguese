import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { describe, expect, it } from "vitest";

import { SECURITY_DOMAINS } from "../../src/shared/config/security.config";
import {
  parseCsp,
  validateCspHeaderScope,
  validateProductionCspHardening,
} from "../../tools/security/csp-contract";

// Gate validate:csp (cadeia build:vercel): ele so conferia igualdade
// SSOT x vercel.json, origem do Turnstile e 'unsafe-inline'/'unsafe-eval'
// em script-src. Provado verde no CLI original com: script-src-elem
// 'unsafe-inline' https: (substitui script-src p/ <script>), fontes amplas
// * https: data: em script-src, header CSP restrito a /admin/(.*),
// script-src-attr 'unsafe-inline' e sem frame-ancestors/object-src/
// base-uri. A CSP validada nao era a CSP efetiva.

const turnstileOrigin = SECURITY_DOMAINS.CLOUDFLARE_TURNSTILE.url;
// CSP de producao vem do vercel.json real: importar SECURITY_HEADERS sob
// vitest (DEV) injeta 'unsafe-inline'/'unsafe-eval' de desenvolvimento.
const productionCsp = (
  JSON.parse(readFileSync(resolve(process.cwd(), "vercel.json"), "utf8")) as {
    headers: Array<{ headers: Array<{ key: string; value: string }> }>;
  }
).headers
  .flatMap((entry) => entry.headers)
  .find((header) => header.key === "Content-Security-Policy")!.value;
const canonicalCsp = [
  "default-src 'self'",
  `script-src 'self' https://*.vercel.live ${turnstileOrigin}`,
  "script-src-attr 'none'",
  "frame-src 'self' " + turnstileOrigin,
  "frame-ancestors 'none'",
  "base-uri 'self'",
  "object-src 'none'",
].join("; ") + ";";

describe("CSP production hardening (fail-closed)", () => {
  it("aceita a CSP canonica, incl. wildcard de subdominio nomeado", () => {
    expect(validateProductionCspHardening(canonicalCsp)).toEqual([]);
    expect(
      validateProductionCspHardening(productionCsp),
    ).toEqual([]);
  });

  it("reprova script-src-elem que afrouxa script-src", () => {
    const csp = canonicalCsp.replace(
      "script-src-attr",
      "script-src-elem 'unsafe-inline' https:; script-src-attr",
    );
    const errors = validateProductionCspHardening(csp);
    expect(errors).toContain(
      "script-src-elem de producao nao pode conter fonte ampla/inline: 'unsafe-inline'",
    );
    expect(errors).toContain(
      "script-src-elem de producao nao pode conter fonte ampla/inline: https:",
    );
  });

  it("reprova fontes amplas em script-src e script-src-attr afrouxado", () => {
    const broad = canonicalCsp.replace(
      "script-src 'self'",
      "script-src 'self' * https: data: blob: 'unsafe-hashes' https://*",
    );
    const errors = validateProductionCspHardening(broad);
    for (const source of ["*", "https:", "data:", "blob:", "'unsafe-hashes'", "https://*"]) {
      expect(errors).toContain(
        `script-src de producao nao pode conter fonte ampla/inline: ${source}`,
      );
    }
    expect(
      validateProductionCspHardening(
        canonicalCsp.replace("script-src-attr 'none'", "script-src-attr 'unsafe-inline'"),
      ),
    ).toContain(
      "script-src-attr de producao nao pode conter fonte ampla/inline: 'unsafe-inline'",
    );
  });

  it("reprova ausencia/afrouxamento de frame-ancestors, object-src e base-uri", () => {
    const dropped = canonicalCsp
      .replace("frame-ancestors 'none'; ", "")
      .replace("base-uri 'self'; ", "")
      .replace("object-src 'none';", "");
    const errors = validateProductionCspHardening(dropped);
    expect(errors).toContain("frame-ancestors ausente na CSP de producao");
    expect(errors).toContain("object-src ausente na CSP de producao");
    expect(errors).toContain("base-uri ausente na CSP de producao");
    expect(
      validateProductionCspHardening(
        canonicalCsp.replace("frame-ancestors 'none'", "frame-ancestors *"),
      ),
    ).toContain(
      "frame-ancestors de producao so pode conter 'none' ou 'self': *",
    );
  });

  it("reprova diretiva duplicada e parse vale a primeira (browser)", () => {
    const duplicated = `script-src 'unsafe-inline'; ${canonicalCsp}`;
    expect(validateProductionCspHardening(duplicated)).toContain(
      "diretiva CSP duplicada (browser ignora as seguintes): script-src",
    );
    // A efetiva e a primeira: o parser nao pode enxergar a segunda, segura.
    expect(parseCsp(duplicated).get("script-src")).toEqual(["'unsafe-inline'"]);
    expect(parseCsp("SCRIPT-SRC 'self'").get("script-src")).toEqual(["'self'"]);
  });

  it("reprova header CSP com escopo restrito ou condicao", () => {
    const header = [{ key: "Content-Security-Policy", value: canonicalCsp }];
    expect(validateCspHeaderScope([{ source: "/(.*)", headers: header }])).toEqual([]);
    expect(
      validateCspHeaderScope([{ source: "/admin/(.*)", headers: header }])[0],
    ).toContain("/admin/(.*)");
    expect(validateCspHeaderScope([{ headers: header }])[0]).toContain("(ausente)");
    expect(
      validateCspHeaderScope([
        { source: "/(.*)", has: [{ type: "host" }], headers: header },
      ])[0],
    ).toContain("has/missing");
  });
});

describe("validate-csp CLI (fixture)", () => {
  const root = process.cwd();
  const tsxCli = resolve(root, "node_modules/tsx/dist/cli.mjs");
  const gate = resolve(root, "tools/security/validate-csp.ts");

  function runGate(source: string, csp: string): { status: number; output: string } {
    const dir = mkdtempSync(join(tmpdir(), "csp-gate-"));
    mkdirSync(join(dir, "public"), { recursive: true });
    mkdirSync(join(dir, "src/shared/components/security"), { recursive: true });
    writeFileSync(
      join(dir, "index.html"),
      '<script src="/theme-init.js"></script><script type="module" src="/src/main.tsx"></script>',
    );
    writeFileSync(join(dir, "public/theme-init.js"), "");
    writeFileSync(join(dir, "src/main.tsx"), "");
    writeFileSync(
      join(dir, "src/shared/components/security/TurnstileWidget.tsx"),
      readFileSync(
        resolve(root, "src/shared/components/security/TurnstileWidget.tsx"),
        "utf8",
      ),
    );
    writeFileSync(
      join(dir, "vercel.json"),
      JSON.stringify({
        headers: [
          { source, headers: [{ key: "Content-Security-Policy", value: csp }] },
        ],
      }),
    );
    try {
      // Raiz derivada do arquivo do gate (348B); fixture entra por arg,
      // nunca pelo cwd (rodar de subpasta validava a árvore errada).
      const output = execFileSync(process.execPath, [tsxCli, gate, dir], {
        cwd: dir,
        encoding: "utf8",
      });
      return { status: 0, output };
    } catch (error) {
      const e = error as { status?: number; stdout?: string; stderr?: string };
      return { status: e.status ?? 1, output: `${e.stdout ?? ""}${e.stderr ?? ""}` };
    }
  }

  it("passa com CSP do SSOT cobrindo todas as rotas", () => {
    const result = runGate("/(.*)", productionCsp);
    expect(result.status).toBe(0);
    expect(result.output).toContain("PASS: CSP sincronizada");
  });

  it("reprova CSP restrita a /admin/(.*) mesmo identica ao SSOT", () => {
    const result = runGate("/admin/(.*)", productionCsp);
    expect(result.status).toBe(1);
    expect(result.output).toContain("deve cobrir todas as rotas");
  });

  it("reprova script-src-elem afrouxado nomeando a diretiva", () => {
    const csp = productionCsp.replace(
      "script-src-attr",
      "script-src-elem 'unsafe-inline' https:; script-src-attr",
    );
    const result = runGate("/(.*)", csp);
    expect(result.status).toBe(1);
    expect(result.output).toContain("script-src-elem de producao nao pode conter");
  });
});
