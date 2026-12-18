import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { afterEach, describe, expect, it } from "vitest";

// Onda 291B: validate-production-sitemap (SEO/release) aprovava falso-verde
// quando o manifest do snapshot sumia ou vinha vazio — o bloco inteiro de
// integridade era opcional (`if (existsSync(manifest))`, `files ?? []`) — e
// dispensava o urlCount em sitemap indexado. O validador resolve public/ e
// tools/release/ pelo cwd, entao o teste roda o script real em fixtures tmp
// com prova negativa para cada vacuo.

const VALIDATOR = resolve(
  process.cwd(),
  "tools/release/validate-production-sitemap.mjs",
);
const ORIGIN = "https://acheguese.com.br";
// SSOT (276+278): fixture deriva dos caminhos exigidos reais.
import { REQUIRED_PATHS, renderRobotsTxt } from "../../tools/release/non-indexable-routes.mjs";

const roots: string[] = [];

afterEach(() => {
  for (const root of roots.splice(0)) {
    rmSync(root, { recursive: true, force: true });
  }
});

function urlset(paths: string[]): string {
  const urls = paths
    .map((path) => `  <url><loc>${ORIGIN}${path}</loc></url>`)
    .join("\n");
  return (
    '<?xml version="1.0" encoding="UTF-8"?>\n' +
    '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n' +
    `${urls}\n</urlset>\n`
  );
}

function sitemapIndex(children: string[]): string {
  const entries = children
    .map((child) => `  <sitemap><loc>${ORIGIN}/${child}</loc></sitemap>`)
    .join("\n");
  return (
    '<?xml version="1.0" encoding="UTF-8"?>\n' +
    '<sitemapindex xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n' +
    `${entries}\n</sitemapindex>\n`
  );
}

type FixtureFile = { name: string; contents: string; locCount: number };

function buildFixture(
  files: FixtureFile[],
  manifestOverrides: Record<string, unknown> | null,
): string {
  const root = mkdtempSync(join(tmpdir(), "sitemap-validator-"));
  roots.push(root);
  mkdirSync(join(root, "public"), { recursive: true });
  mkdirSync(join(root, "tools/release"), { recursive: true });
  for (const file of files) {
    writeFileSync(join(root, "public", file.name), file.contents);
  }
  writeFileSync(join(root, "public/robots.txt"), renderRobotsTxt());
  if (manifestOverrides !== null) {
    const manifest = {
      schemaVersion: 1,
      generatedAt: new Date(Date.now() - 86_400_000).toISOString(),
      source: "remote",
      urlCount: files.reduce(
        (total, file) =>
          total + (file.name === "sitemap.xml" && files.length > 1 ? 0 : file.locCount),
        0,
      ),
      files: files.map((file) => ({
        path: `public/${file.name}`,
        sha256: createHash("sha256").update(file.contents).digest("hex"),
        urlCount: file.locCount,
      })),
      ...manifestOverrides,
    };
    writeFileSync(
      join(root, "tools/release/sitemap-snapshot.json"),
      `${JSON.stringify(manifest, null, 2)}\n`,
    );
  }
  return root;
}

function runValidator(root: string) {
  return spawnSync(process.execPath, [VALIDATOR, "public"], {
    cwd: root,
    encoding: "utf8",
  });
}

const singleFile = (): FixtureFile[] => [
  {
    name: "sitemap.xml",
    contents: urlset(REQUIRED_PATHS),
    locCount: REQUIRED_PATHS.length,
  },
];

const indexedFiles = (): FixtureFile[] => [
  {
    name: "sitemap.xml",
    contents: sitemapIndex(["sitemap-1.xml", "sitemap-2.xml"]),
    locCount: 2,
  },
  {
    name: "sitemap-1.xml",
    contents: urlset(REQUIRED_PATHS.slice(0, 6)),
    locCount: 6,
  },
  {
    name: "sitemap-2.xml",
    contents: urlset(REQUIRED_PATHS.slice(6)),
    locCount: REQUIRED_PATHS.length - 6,
  },
];

describe("production sitemap validator fail-closed (onda 291B)", () => {
  it("accepts a snapshot whose manifest exactly covers the validated files", () => {
    const result = runValidator(buildFixture(singleFile(), {}));

    expect(result.status, result.stderr).toBe(0);
    expect(result.stdout).toContain(`valid (${REQUIRED_PATHS.length} URLs)`);
  });

  it("accepts an indexed snapshot with exact manifest coverage", () => {
    const result = runValidator(buildFixture(indexedFiles(), {}));

    expect(result.status, result.stderr).toBe(0);
    expect(result.stdout).toContain(`valid index (2 files, ${REQUIRED_PATHS.length} URLs)`);
  });

  it("rejects a missing snapshot manifest instead of skipping integrity", () => {
    const result = runValidator(buildFixture(singleFile(), null));

    expect(result.status).not.toBe(0);
    expect(result.stderr).toContain("manifest is missing");
  });

  it("rejects an empty manifest file list", () => {
    const result = runValidator(buildFixture(singleFile(), { files: [] }));

    expect(result.status).not.toBe(0);
    expect(result.stderr).toContain("files is missing or empty");
  });

  it("rejects a manifest that does not cover the validated sitemap", () => {
    const [file] = singleFile();
    const result = runValidator(
      buildFixture(singleFile(), {
        files: [
          {
            path: "public/other.xml",
            sha256: createHash("sha256").update(file.contents).digest("hex"),
            urlCount: file.locCount,
          },
        ],
      }),
    );

    expect(result.status).not.toBe(0);
    expect(result.stderr).toContain("not one of the validated sitemap files");
  });

  it("rejects stale manifest urlCount even for an indexed sitemap", () => {
    const result = runValidator(
      buildFixture(indexedFiles(), { urlCount: 999 }),
    );

    expect(result.status).not.toBe(0);
    expect(result.stderr).toContain(`manifest urlCount 999 != ${REQUIRED_PATHS.length} URLs`);
  });

  it("rejects per-file urlCount drift in the manifest", () => {
    const [file] = singleFile();
    const result = runValidator(
      buildFixture(singleFile(), {
        files: [
          {
            path: "public/sitemap.xml",
            sha256: createHash("sha256").update(file.contents).digest("hex"),
            urlCount: file.locCount + 1,
          },
        ],
      }),
    );

    expect(result.status).not.toBe(0);
    expect(result.stderr).toContain("urlCount for public/sitemap.xml");
  });

  it("rejects an invalid or future manifest generatedAt", () => {
    const invalid = runValidator(
      buildFixture(singleFile(), { generatedAt: "not-a-date" }),
    );
    expect(invalid.status).not.toBe(0);
    expect(invalid.stderr).toContain("generatedAt is invalid or in the future");

    const future = runValidator(
      buildFixture(singleFile(), {
        generatedAt: new Date(Date.now() + 86_400_000).toISOString(),
      }),
    );
    expect(future.status).not.toBe(0);
    expect(future.stderr).toContain("generatedAt is invalid or in the future");
  });
});
