import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";

const ROOT = process.cwd();
const ORIGIN = "https://acheguese.com.br";
// SSOT: caminhos exigidos e robots derivam de non-indexable-routes.mjs,
// nunca de lista local que drifta do gate.
import {
  REQUIRED_PATHS,
  renderRobotsTxt,
} from "../../tools/release/non-indexable-routes.mjs";
const REQUIRED = REQUIRED_PATHS;
const ROBOTS = renderRobotsTxt();

const tempDirs: string[] = [];
afterEach(() => {
  for (const dir of tempDirs.splice(0)) {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

function urlset(locs: string[], extra = ""): string {
  const entries = locs
    .map((loc) => (loc.startsWith("<") ? loc : `<url><loc>${loc}</loc></url>`))
    .join("\n");
  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${extra}\n${entries}\n</urlset>\n`;
}

interface FixtureOptions {
  sitemapXml: string;
  childXml?: string;
  urlCount: number;
  manifest?: "valid" | "missing" | "empty-files";
}

function runValidator(options: FixtureOptions) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "sitemap-validator-"));
  tempDirs.push(dir);
  const releaseDir = path.join(dir, "tools", "release");
  const publicDir = path.join(dir, "public");
  fs.mkdirSync(releaseDir, { recursive: true });
  fs.mkdirSync(publicDir, { recursive: true });
  // Copy the real validator so the manifest is resolved relative to the
  // script (its sibling), exactly as in production.
  fs.copyFileSync(
    path.join(ROOT, "tools/release/validate-production-sitemap.mjs"),
    path.join(releaseDir, "validate-production-sitemap.mjs"),
  );
  // O validator importa o SSOT sibling; copiar so ele quebra a fixture.
  fs.copyFileSync(
    path.join(ROOT, "tools/release/non-indexable-routes.mjs"),
    path.join(releaseDir, "non-indexable-routes.mjs"),
  );
  fs.writeFileSync(path.join(publicDir, "sitemap.xml"), options.sitemapXml);
  if (options.childXml) {
    fs.writeFileSync(path.join(publicDir, "sitemap-1.xml"), options.childXml);
  }
  fs.writeFileSync(path.join(publicDir, "robots.txt"), ROBOTS);

  if (options.manifest !== "missing") {
    const filenames = options.childXml
      ? ["sitemap.xml", "sitemap-1.xml"]
      : ["sitemap.xml"];
    const files =
      options.manifest === "empty-files"
        ? []
        : filenames.map((filename) => {
            const contents = fs.readFileSync(
              path.join(publicDir, filename),
              "utf8",
            );
            return {
              path: `public/${filename}`,
              sha256: createHash("sha256").update(contents).digest("hex"),
              // <loc> em comentario XML nao e URL validada.
              urlCount: (
                contents
                  .replace(/<!--[\s\S]*?-->/g, "")
                  .match(/<loc[\s>]/g) ?? []
              ).length,
            };
          });
    fs.writeFileSync(
      path.join(releaseDir, "sitemap-snapshot.json"),
      JSON.stringify({
        schemaVersion: 1,
        source: "remote",
        generatedAt: new Date().toISOString(),
        urlCount: options.urlCount,
        files,
      }),
    );
  }

  const result = spawnSync(
    process.execPath,
    [path.join(releaseDir, "validate-production-sitemap.mjs"), "public"],
    { cwd: dir, encoding: "utf8" },
  );
  return { status: result.status, output: `${result.stdout}\n${result.stderr}` };
}

const requiredLocs = REQUIRED.map((p) => `${ORIGIN}${p}`);

describe("production sitemap validator hardening", () => {
  it("accepts a valid sitemap, including attribute, CDATA and entity <loc> forms", () => {
    const locs = [
      ...requiredLocs,
      `<url><loc data-kind="page">${ORIGIN}/pagina-extra</loc></url>`,
      `<url><loc><![CDATA[${ORIGIN}/outra-pagina]]></loc></url>`,
      `<url><loc>${ORIGIN}/pagina&#45;entidade</loc></url>`,
    ];
    const { status, output } = runValidator({
      sitemapXml: urlset(locs),
      urlCount: locs.length,
    });
    expect(output).toContain("valid");
    expect(status).toBe(0);
  });

  it.each([
    "/%61dmin",
    "/ADMIN",
    "//admin",
    "/%2561dmin",
    "/admin%2fpainel",
    "/%6dobilidade",
    "/ba/MOBILIDADE",
  ])("rejects forbidden route leaked as %s", (leakedPath) => {
    const locs = [...requiredLocs, `${ORIGIN}${leakedPath}`];
    const { status, output } = runValidator({
      sitemapXml: urlset(locs),
      urlCount: locs.length,
    });
    expect(status).not.toBe(0);
    expect(output).toMatch(/leaked into sitemap/);
  });

  it.each([
    `<url><loc data-kind="page">${ORIGIN}/admin</loc></url>`,
    `<url><loc><![CDATA[${ORIGIN}/admin]]></loc></url>`,
    `<url><loc>${ORIGIN}/&#97;dmin</loc></url>`,
  ])("rejects forbidden route hidden in non-plain <loc>: %s", (loc) => {
    const locs = [...requiredLocs, loc];
    const { status, output } = runValidator({
      sitemapXml: urlset(locs),
      urlCount: locs.length,
    });
    expect(status).not.toBe(0);
    expect(output).toMatch(/leaked into sitemap/);
  });

  it("does not let an XML comment satisfy a required path", () => {
    const locs = [
      ...requiredLocs.filter((loc) => !loc.endsWith("/sobre")),
      `${ORIGIN}/pagina-extra`,
    ];
    const { status, output } = runValidator({
      sitemapXml: urlset(
        locs,
        `<!-- <url><loc>${ORIGIN}/sobre</loc></url> -->`,
      ),
      urlCount: locs.length,
    });
    expect(status).not.toBe(0);
    expect(output).toContain("required sitemap path is missing: /sobre");
  });

  it("ignores a forbidden route that only appears in an XML comment", () => {
    const { status } = runValidator({
      sitemapXml: urlset(
        requiredLocs,
        `<!-- <url><loc>${ORIGIN}/admin</loc></url> -->`,
      ),
      urlCount: requiredLocs.length,
    });
    expect(status).toBe(0);
  });

  it("fails closed when the snapshot manifest is missing", () => {
    const { status, output } = runValidator({
      sitemapXml: urlset(requiredLocs),
      urlCount: requiredLocs.length,
      manifest: "missing",
    });
    expect(status).not.toBe(0);
    expect(output).toContain("manifest is missing");
  });

  it("fails closed when the snapshot manifest lists no files", () => {
    const { status, output } = runValidator({
      sitemapXml: urlset(requiredLocs),
      urlCount: requiredLocs.length,
      manifest: "empty-files",
    });
    expect(status).not.toBe(0);
    expect(output).toContain("files is missing or empty");
  });

  it("checks manifest urlCount for a sitemap index too", () => {
    const indexXml = `<?xml version="1.0" encoding="UTF-8"?>\n<sitemapindex xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n<sitemap><loc>${ORIGIN}/sitemap-1.xml</loc></sitemap>\n</sitemapindex>\n`;
    const childXml = urlset(requiredLocs);

    const valid = runValidator({
      sitemapXml: indexXml,
      childXml,
      urlCount: requiredLocs.length,
    });
    expect(valid.status).toBe(0);

    const drifted = runValidator({
      sitemapXml: indexXml,
      childXml,
      urlCount: requiredLocs.length + 1,
    });
    expect(drifted.status).not.toBe(0);
    expect(drifted.output).toContain("manifest urlCount");
  });
});
