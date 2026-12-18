import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const ROOT = process.cwd();
const VALIDATOR = join(ROOT, "tools/release/validate-production-sitemap.mjs");

// SSOT: caminhos exigidos e robots derivam de non-indexable-routes.mjs.
import {
  REQUIRED_PATHS as SSOT_REQUIRED_PATHS,
  renderRobotsTxt,
} from "../../tools/release/non-indexable-routes.mjs";
const REQUIRED_PATHS = SSOT_REQUIRED_PATHS.map((path) =>
  path === "/" ? "" : path,
);
const SITEMAP = [
  '<?xml version="1.0" encoding="UTF-8"?>',
  '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
  ...REQUIRED_PATHS.map(
    (path) => `  <url><loc>https://acheguese.com.br${path}</loc></url>`,
  ),
  "</urlset>",
  "",
].join("\n");

const REQUIRED_DISALLOWS = [
  "/admin/",
  "/conta/",
  "/checkout/",
  "/pagamento/",
  "/central/",
  "/api/",
]
  .map((path) => `Disallow: ${path}`)
  .join("\n");

const VALID_ROBOTS = renderRobotsTxt();

function runValidator(robots: string) {
  const root = mkdtempSync(join(tmpdir(), "acheguese-sitemap-robots-"));
  try {
    mkdirSync(join(root, "public"), { recursive: true });
    mkdirSync(join(root, "tools/release"), { recursive: true });
    writeFileSync(join(root, "public/sitemap.xml"), SITEMAP);
    writeFileSync(join(root, "public/robots.txt"), robots);
    writeFileSync(
      join(root, "tools/release/sitemap-snapshot.json"),
      JSON.stringify({
        schemaVersion: 1,
        source: "remote",
        generatedAt: new Date().toISOString(),
        urlCount: REQUIRED_PATHS.length,
        files: [
          {
            path: "public/sitemap.xml",
            sha256: createHash("sha256").update(SITEMAP).digest("hex"),
            urlCount: REQUIRED_PATHS.length,
          },
        ],
      }),
    );
    const result = spawnSync(process.execPath, [VALIDATOR, "public"], {
      cwd: root,
      encoding: "utf8",
    });
    return { status: result.status, output: `${result.stdout}${result.stderr}` };
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
}

describe("validate-production-sitemap robots por grupo", () => {
  it("aceita wildcard completo + bot totalmente bloqueado", () => {
    expect(runValidator(VALID_ROBOTS).status).toBe(0);
  });

  it("rejeita grupo especifico fora da allowlist SSOT, mesmo repetindo Disallow", () => {
    // SSOT (non-indexable-routes): grupo especifico nao permitido reprova
    // mesmo repetindo os Disallow obrigatorios — robots e gerado, nao editado.
    const robots = `${VALID_ROBOTS}\nUser-agent: Googlebot\nAllow: /\n${REQUIRED_DISALLOWS}\n`;
    const { status, output } = runValidator(robots);
    expect(status).not.toBe(0);
    expect(output).toContain("SSOT allowlist");
  });

  it("valida a arvore real (public/)", () => {
    const result = spawnSync(process.execPath, [VALIDATOR, "public"], {
      cwd: ROOT,
      encoding: "utf8",
    });
    expect(result.status, `${result.stdout}${result.stderr}`).toBe(0);
  });

  it.each([
    [
      "Allow: / so no grupo especifico, wildcard bloqueado",
      `User-agent: *\nDisallow: /\n\nUser-agent: Googlebot\nAllow: /\n${REQUIRED_DISALLOWS}\n\nSitemap: https://acheguese.com.br/sitemap.xml\n`,
    ],
    [
      "grupo especifico sem Disallow reabre areas protegidas",
      `${VALID_ROBOTS}\nUser-agent: Googlebot\nAllow: /\nCrawl-delay: 0\n`,
    ],
    [
      "Allow nao-raiz reabre area protegida",
      VALID_ROBOTS.replace("Allow: /\n", "Allow: /\nAllow: /admin/\n"),
    ],
    [
      "Disallow bloqueia rota obrigatoria do sitemap",
      VALID_ROBOTS.replace("Allow: /\n", "Allow: /\nDisallow: /sobre\n"),
    ],
    [
      "Disallow com wildcard bloqueia rotas obrigatorias",
      VALID_ROBOTS.replace("Allow: /\n", "Allow: /\nDisallow: /*\n"),
    ],
    [
      "segunda diretiva Sitemap para host externo",
      `${VALID_ROBOTS}Sitemap: https://evil.example/sitemap.xml\n`,
    ],
    [
      "bot bloqueado com Allow: / (empate vence o Disallow)",
      `${VALID_ROBOTS}\nUser-agent: SemrushBot\nDisallow: /\nAllow: /\n`,
    ],
    [
      "diretiva desconhecida",
      VALID_ROBOTS.replace("Allow: /\n", "Allow: /\nHost: acheguese.com.br\n"),
    ],
    [
      "linha malformada",
      VALID_ROBOTS.replace("Allow: /\n", "Allow: /\nisto nao e uma diretiva\n"),
    ],
  ])("rejeita: %s", (_label, robots) => {
    const { status, output } = runValidator(robots);
    expect(status, output).not.toBe(0);
  });
});
