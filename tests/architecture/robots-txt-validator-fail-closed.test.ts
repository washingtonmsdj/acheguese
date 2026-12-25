import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { afterEach, describe, expect, it } from "vitest";

// Onda 292B: o robots.txt tinha grupos Googlebot/Bingbot so com
// "Allow: /". Pelo protocolo o crawler usa somente o grupo mais
// especifico e nao herda o "*", entao Google e Bing podiam rastrear os
// prefixos privados que o "*" bloqueava. Nenhum gate conferia o arquivo.
// O validador e fail-closed e roda no runner de producao (public e dist).

const VALIDATOR = resolve(
  process.cwd(),
  "tools/release/validate-robots-txt.mjs",
);

const PRIVATE_DISALLOWS = [
  "/admin/",
  "/conta/",
  "/checkout/",
  "/pagamento/",
  "/central/",
  "/api/",
];

function robotsTxt(extraGroups = "", starDisallows = PRIVATE_DISALLOWS): string {
  return [
    "User-agent: *",
    "Allow: /",
    ...starDisallows.map((prefix) => `Disallow: ${prefix}`),
    "",
    "Sitemap: https://acheguese.com.br/sitemap.xml",
    extraGroups,
  ].join("\n");
}

const roots: string[] = [];

afterEach(() => {
  for (const root of roots.splice(0)) {
    rmSync(root, { recursive: true, force: true });
  }
});

function runValidator(content: string | null) {
  const root = mkdtempSync(join(tmpdir(), "robots-validator-"));
  roots.push(root);
  const target = join(root, "public");
  mkdirSync(target, { recursive: true });
  if (content !== null) {
    writeFileSync(join(target, "robots.txt"), content);
  }
  return spawnSync("node", [VALIDATOR, target], { encoding: "utf8" });
}

describe("validate-robots-txt fail-closed", () => {
  it("aprova o robots.txt real do repo", () => {
    const result = spawnSync("node", [VALIDATOR, "public"], {
      encoding: "utf8",
    });
    expect(result.status, result.stderr).toBe(0);
  });

  it("aprova grupo bloqueado total e grupo especifico que repete os bloqueios", () => {
    const specific = [
      "",
      "User-agent: Googlebot",
      "Allow: /",
      ...PRIVATE_DISALLOWS.map((prefix) => `Disallow: ${prefix}`),
      "",
      "User-agent: AhrefsBot",
      "Disallow: /",
    ].join("\n");
    const result = runValidator(robotsTxt(specific));
    expect(result.status, result.stderr).toBe(0);
  });

  it("reprova a regressao: grupo Googlebot so com Allow libera prefixos privados", () => {
    const result = runValidator(
      robotsTxt("\nUser-agent: Googlebot\nAllow: /\nCrawl-delay: 0\n"),
    );
    expect(result.status).toBe(1);
    expect(result.stderr).toContain('grupo "googlebot" nao bloqueia /admin/');
    expect(result.stderr).toContain('grupo "googlebot" nao bloqueia /api/');
  });

  it("reprova arquivo ausente, vazio e so com comentarios", () => {
    expect(runValidator(null).status).toBe(1);
    expect(runValidator("").status).toBe(1);
    expect(runValidator("# so comentario\n").status).toBe(1);
  });

  it("reprova sem grupo *, sem Sitemap e com Sitemap nao-https", () => {
    const noStar = robotsTxt().replace("User-agent: *", "User-agent: Googlebot");
    expect(runValidator(noStar).status).toBe(1);

    const noSitemap = robotsTxt().replace(
      "Sitemap: https://acheguese.com.br/sitemap.xml\n",
      "",
    );
    const noSitemapResult = runValidator(noSitemap);
    expect(noSitemapResult.status).toBe(1);
    expect(noSitemapResult.stderr).toContain("sem linha Sitemap");

    const httpSitemap = robotsTxt().replace("https://", "http://");
    expect(runValidator(httpSitemap).status).toBe(1);
  });

  it("reprova grupo * sem um dos bloqueios privados obrigatorios", () => {
    const result = runValidator(
      robotsTxt("", PRIVATE_DISALLOWS.filter((prefix) => prefix !== "/conta/")),
    );
    expect(result.status).toBe(1);
    expect(result.stderr).toContain('grupo "*" nao bloqueia /conta/');
  });

  it("reprova diretiva com typo, linha malformada e grupo duplicado", () => {
    const typo = robotsTxt().replace("Disallow: /admin/", "Disalow: /admin/");
    const typoResult = runValidator(typo);
    expect(typoResult.status).toBe(1);
    expect(typoResult.stderr).toContain('diretiva desconhecida "disalow"');

    expect(runValidator(`${robotsTxt()}\nlinha solta\n`).status).toBe(1);

    const duplicated = robotsTxt("\nUser-agent: *\nDisallow: /\n");
    const duplicatedResult = runValidator(duplicated);
    expect(duplicatedResult.status).toBe(1);
    expect(duplicatedResult.stderr).toContain("grupo duplicado");
  });

  it("reprova Allow que reabre prefixo privado e Disallow vazio", () => {
    const reopened = robotsTxt(
      [
        "",
        "User-agent: Googlebot",
        ...PRIVATE_DISALLOWS.map((prefix) => `Disallow: ${prefix}`),
        "Allow: /admin/publico/",
      ].join("\n"),
    );
    const reopenedResult = runValidator(reopened);
    expect(reopenedResult.status).toBe(1);
    expect(reopenedResult.stderr).toContain("reabre prefixo privado");

    const emptyDisallow = robotsTxt("\nUser-agent: Bingbot\nDisallow:\n");
    expect(runValidator(emptyDisallow).status).toBe(1);
  });

  it("roda no runner de producao sobre public e sobre dist", () => {
    const runner = readFileSync(
      resolve(process.cwd(), "tools/release/run-vercel-production-build.mjs"),
      "utf8",
    );
    expect(runner).toContain(
      '["node", ["tools/release/validate-robots-txt.mjs", "public"]]',
    );
    expect(runner).toContain(
      '["node", ["tools/release/validate-robots-txt.mjs", "dist"]]',
    );
  });
});
