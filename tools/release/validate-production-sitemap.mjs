import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";

import {
  assertRobotsMatchesSsot,
  CANONICAL_ORIGIN,
  NON_INDEXABLE_PREFIXES,
  REQUIRED_PATHS,
} from "./non-indexable-routes.mjs";

const SITEMAP_MAX_URLS = 50_000;
const SITEMAP_MAX_BYTES = 50 * 1024 * 1024;
const SITEMAP_INDEX_MAX_ENTRIES = 50_000;
// Gastronomia, servicos e eventos (agenda) sao modulos ativos do portal
// (decisao do dono 2026-12-13); so segmentos de modulos pausados vazam aqui.
const DISABLED_ROUTE_SEGMENTS = new Set([
  "mobilidade",
  "comunidade",
  "classificados",
  "vagas",
  "educacao",
  "pontos-turisticos",
  "cupons",
  "gamificacao",
  "analytics",
]);

const target = process.argv[2] ?? "public";
if (!new Set(["public", "dist"]).has(target)) {
  throw new Error(`unsupported sitemap validation target: ${target}`);
}

const targetRoot = path.resolve(target);
const sitemapPath = path.resolve(targetRoot, "sitemap.xml");
const robotsPath = path.resolve(targetRoot, "robots.txt");

function readRequiredFile(filePath, label) {
  if (!fs.existsSync(filePath)) {
    throw new Error(`${label} is missing: ${filePath}`);
  }

  const size = fs.statSync(filePath).size;
  if (size > SITEMAP_MAX_BYTES && label.startsWith("sitemap")) {
    throw new Error(`${label} exceeds 50MB uncompressed: ${size} bytes`);
  }

  const contents = fs.readFileSync(filePath, "utf8").trim();
  if (!contents) {
    throw new Error(`${label} is empty: ${filePath}`);
  }

  return contents;
}

function assertXmlEnvelope(contents, rootElement, label) {
  if (/<!doctype\s+html|<html[\s>]/i.test(contents)) {
    throw new Error(`${label} contains HTML instead of XML`);
  }
  if (!/^<\?xml\b/i.test(contents)) {
    throw new Error(`${label} is missing its XML declaration`);
  }
  if (
    !new RegExp(
      `<${rootElement}\\b[^>]*xmlns=["']http:\\/\\/www\\.sitemaps\\.org\\/schemas\\/sitemap\\/0\\.9["'][^>]*>`,
      "i",
    ).test(contents)
  ) {
    throw new Error(`${label} is missing the canonical sitemap namespace`);
  }
  if (!new RegExp(`</${rootElement}>\\s*$`, "i").test(contents)) {
    throw new Error(`${label} does not close ${rootElement}`);
  }
}

function extractLocUrls(contents) {
  return [...contents.matchAll(/<loc>([^<]+)<\/loc>/g)].map((match) =>
    match[1].trim(),
  );
}

function parseUrlset(contents, label) {
  assertXmlEnvelope(contents, "urlset", label);
  const urls = extractLocUrls(contents);
  if (urls.length > SITEMAP_MAX_URLS) {
    throw new Error(`${label} exceeds the 50,000 URL protocol limit: ${urls.length}`);
  }
  return urls;
}

function parseCanonicalUrl(rawUrl, label) {
  let url;
  try {
    url = new URL(rawUrl);
  } catch {
    throw new Error(`${label} contains an invalid URL: ${rawUrl}`);
  }

  if (url.origin !== CANONICAL_ORIGIN) {
    throw new Error(`${label} contains non-canonical origin: ${rawUrl}`);
  }
  if (url.search || url.hash) {
    throw new Error(`${label} URL must not contain query/hash: ${rawUrl}`);
  }
  if (url.username || url.password) {
    throw new Error(`${label} URL must not contain credentials: ${rawUrl}`);
  }
  if (/localhost|127\.0\.0\.1|ordax/i.test(rawUrl)) {
    throw new Error(`${label} contains a non-production host or legacy marker: ${rawUrl}`);
  }

  return url;
}

function resolveIndexedSitemap(rawUrl) {
  const url = parseCanonicalUrl(rawUrl, "sitemap index");
  const relativePath = decodeURIComponent(url.pathname).replace(/^\/+/, "");
  const localPath = path.resolve(targetRoot, relativePath);
  if (
    !relativePath ||
    !relativePath.endsWith(".xml") ||
    localPath === sitemapPath ||
    (localPath !== targetRoot && !localPath.startsWith(`${targetRoot}${path.sep}`))
  ) {
    throw new Error(`sitemap index references an invalid local child: ${rawUrl}`);
  }
  return localPath;
}

function readSitemapUrls() {
  const rootSitemap = readRequiredFile(sitemapPath, "sitemap root");

  if (/<sitemapindex\b/i.test(rootSitemap)) {
    assertXmlEnvelope(rootSitemap, "sitemapindex", "sitemap root");
    const indexedUrls = extractLocUrls(rootSitemap);
    if (indexedUrls.length === 0) {
      throw new Error("sitemap index contains no child sitemaps");
    }
    if (indexedUrls.length > SITEMAP_INDEX_MAX_ENTRIES) {
      throw new Error(
        `sitemap index exceeds the 50,000 entry protocol limit: ${indexedUrls.length}`,
      );
    }
    if (new Set(indexedUrls).size !== indexedUrls.length) {
      throw new Error("sitemap index contains duplicate child URLs");
    }

    const urls = [];
    const validatedFiles = [
      { relativePath: "sitemap.xml", locCount: indexedUrls.length },
    ];
    for (const indexedUrl of indexedUrls) {
      const childPath = resolveIndexedSitemap(indexedUrl);
      const childLabel = `sitemap child ${path.basename(childPath)}`;
      const child = readRequiredFile(childPath, childLabel);
      const childUrls = parseUrlset(child, childLabel);
      urls.push(...childUrls);
      validatedFiles.push({
        relativePath: path
          .relative(targetRoot, childPath)
          .split(path.sep)
          .join("/"),
        locCount: childUrls.length,
      });
    }

    return { urls, indexedFiles: indexedUrls.length, validatedFiles };
  }

  const urls = parseUrlset(rootSitemap, "sitemap root");
  return {
    urls,
    indexedFiles: 0,
    validatedFiles: [{ relativePath: "sitemap.xml", locCount: urls.length }],
  };
}

const { urls, indexedFiles, validatedFiles } = readSitemapUrls();
if (!fs.existsSync(robotsPath)) {
  throw new Error(`robots.txt is missing: ${robotsPath}`);
}
// Sem trim: assertRobotsMatchesSsot exige byte-igualdade com o gerado.
const robots = fs.readFileSync(robotsPath, "utf8");
if (!robots.trim()) {
  throw new Error(`robots.txt is empty: ${robotsPath}`);
}

if (urls.length < REQUIRED_PATHS.length) {
  throw new Error(`sitemap contains too few URLs: ${urls.length}`);
}

const uniqueUrls = new Set(urls);
const canonicalPaths = new Set();
if (uniqueUrls.size !== urls.length) {
  throw new Error("sitemap set contains duplicate <loc> URLs across files");
}

for (const rawUrl of urls) {
  const url = parseCanonicalUrl(rawUrl, "sitemap");
  const pathname = url.pathname.replace(/\/+$/, "") || "/";
  canonicalPaths.add(pathname);

  const leakedPrefix = NON_INDEXABLE_PREFIXES.find(
    (prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`),
  );
  if (leakedPrefix) {
    throw new Error(`non-indexable route leaked into sitemap: ${pathname}`);
  }

  const segments = pathname.split("/").filter(Boolean);
  const disabledSegment = segments.find((segment) =>
    DISABLED_ROUTE_SEGMENTS.has(segment),
  );
  if (disabledSegment) {
    throw new Error(`disabled route leaked into sitemap: ${pathname}`);
  }
}

for (const requiredPath of REQUIRED_PATHS) {
  const normalizedRequiredPath = requiredPath.replace(/\/+$/, "") || "/";
  if (!canonicalPaths.has(normalizedRequiredPath)) {
    throw new Error(`required sitemap path is missing: ${normalizedRequiredPath}`);
  }
}

assertRobotsMatchesSsot(robots);

// Committed snapshot integrity: the build consumes public/sitemap.xml as a
// versioned snapshot refreshed outside the build (#305). The manifest must
// describe exactly the files being validated, from the remote source.
// Fail-closed (onda 291B): a missing/empty/stale manifest used to skip this
// whole block and approve the snapshot unverified, and the urlCount check
// was waived for indexed sitemaps. The expected file set and per-file loc
// counts are derived from the files actually validated above (SSOT), not
// from the manifest itself.
const manifestPath = path.resolve("tools/release/sitemap-snapshot.json");
if (!fs.existsSync(manifestPath)) {
  throw new Error(
    "sitemap snapshot manifest is missing: tools/release/sitemap-snapshot.json; " +
      "run npm run refresh:sitemap-snapshot and commit it with the snapshot",
  );
}
{
  const manifest = JSON.parse(fs.readFileSync(manifestPath, "utf8"));
  if (manifest.schemaVersion !== 1) {
    throw new Error(
      `sitemap snapshot manifest schemaVersion is ${manifest.schemaVersion}, not 1`,
    );
  }
  if (manifest.source !== "remote") {
    throw new Error(
      `sitemap snapshot manifest source is ${manifest.source}, not remote; ` +
        "refusing to publish a fallback snapshot",
    );
  }
  if (manifest.urlCount !== urls.length) {
    throw new Error(
      `sitemap snapshot manifest urlCount ${manifest.urlCount} != ${urls.length} URLs; ` +
        "run npm run refresh:sitemap-snapshot and commit both files",
    );
  }
  if (!Array.isArray(manifest.files) || manifest.files.length === 0) {
    throw new Error(
      "sitemap snapshot manifest files is missing or empty; " +
        "run npm run refresh:sitemap-snapshot and commit both files",
    );
  }
  const expectedByPath = new Map(
    validatedFiles.map((file) => [`public/${file.relativePath}`, file]),
  );
  const seenPaths = new Set();
  for (const file of manifest.files) {
    const expected = expectedByPath.get(file.path);
    if (!expected) {
      throw new Error(
        `sitemap snapshot manifest lists ${file.path}, which is not one of ` +
          `the validated sitemap files (${[...expectedByPath.keys()].join(", ")})`,
      );
    }
    if (seenPaths.has(file.path)) {
      throw new Error(
        `sitemap snapshot manifest lists ${file.path} more than once`,
      );
    }
    seenPaths.add(file.path);
    if (file.urlCount !== expected.locCount) {
      throw new Error(
        `sitemap snapshot manifest urlCount for ${file.path} is ` +
          `${file.urlCount} != ${expected.locCount} <loc> entries; ` +
          "run npm run refresh:sitemap-snapshot and commit both files",
      );
    }
    const localPath = path.resolve(targetRoot, expected.relativePath);
    const digest = createHash("sha256")
      .update(fs.readFileSync(localPath))
      .digest("hex");
    if (digest !== file.sha256) {
      throw new Error(
        `sitemap snapshot hash drift for ${expected.relativePath}; ` +
          "run npm run refresh:sitemap-snapshot and commit both files",
      );
    }
  }
  for (const expectedPath of expectedByPath.keys()) {
    if (!seenPaths.has(expectedPath)) {
      throw new Error(
        `sitemap snapshot manifest does not cover validated file ${expectedPath}; ` +
          "run npm run refresh:sitemap-snapshot and commit both files",
      );
    }
  }
  const generatedAt = Date.parse(manifest.generatedAt);
  if (!Number.isFinite(generatedAt) || generatedAt > Date.now()) {
    throw new Error(
      `sitemap snapshot manifest generatedAt is invalid or in the future: ${manifest.generatedAt}`,
    );
  }
  const ageDays = (Date.now() - generatedAt) / 86_400_000;
  if (ageDays > 14) {
    console.warn(
      `::warning title=Sitemap snapshot stale::generatedAt=${manifest.generatedAt}; ` +
        "refresh outside the build with npm run refresh:sitemap-snapshot",
    );
  }
}

console.log(
  indexedFiles > 0
    ? `[sitemap] ${target}: valid index (${indexedFiles} files, ${urls.length} URLs)`
    : `[sitemap] ${target}: valid (${urls.length} URLs)`,
);
