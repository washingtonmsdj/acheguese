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
// Areas que nenhum crawler nao bloqueado pode acessar. Grupo especifico
// (ex.: Googlebot) substitui o grupo "*" inteiro (RFC 9309): sem repetir
// estes Disallow, o grupo especifico reabre todas as areas abaixo.
const REQUIRED_ROBOTS_DISALLOWS = [
  "/admin/",
  "/conta/",
  "/checkout/",
  "/pagamento/",
  "/central/",
  "/api/",
];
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

// XML comments are not content: a <loc> inside <!-- ... --> must neither
// satisfy a required path nor hide a leak. CDATA sections are content and
// are preserved verbatim (a comment marker inside CDATA is literal text).
function stripXmlComments(contents) {
  return contents
    .split(/(<!\[CDATA\[[\s\S]*?\]\]>)/g)
    .map((part) =>
      part.startsWith("<![CDATA[")
        ? part
        : part.replace(/<!--[\s\S]*?-->/g, ""),
    )
    .join("");
}

function decodeXmlEntities(text) {
  return text.replace(
    /&(#x[0-9a-fA-F]+|#\d+|amp|lt|gt|quot|apos);/g,
    (entity, body) => {
      if (body.startsWith("#x")) {
        return String.fromCodePoint(Number.parseInt(body.slice(2), 16));
      }
      if (body.startsWith("#")) {
        return String.fromCodePoint(Number.parseInt(body.slice(1), 10));
      }
      return { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'" }[body] ?? entity;
    },
  );
}

function extractLocUrls(contents) {
  const stripped = stripXmlComments(contents);
  const attrs = String.raw`(?:[^>"']|"[^"]*"|'[^']*')*`;
  if (new RegExp(`<loc\\b${attrs}/>`, "i").test(stripped)) {
    throw new Error("sitemap contains an empty self-closing <loc/> element");
  }
  const matches = [
    ...stripped.matchAll(
      new RegExp(`<loc\\b${attrs}>([\\s\\S]*?)</loc\\s*>`, "gi"),
    ),
  ];
  const openings = stripped.match(/<loc\b/gi)?.length ?? 0;
  const closings = stripped.match(/<\/loc\s*>/gi)?.length ?? 0;
  if (openings !== matches.length || closings !== matches.length) {
    throw new Error("sitemap contains a malformed <loc> element");
  }
  return matches.map((match) => {
    const inner = match[1].trim();
    const cdata = inner.match(/^<!\[CDATA\[([\s\S]*?)\]\]>$/);
    // CDATA is literal text: entities inside it are not decoded.
    return cdata ? cdata[1].trim() : decodeXmlEntities(inner);
  });
}

// Leak checks must see the route a server/router would resolve, not the raw
// pathname bytes: /%61dmin, /ADMIN, //admin and /%6dobilidade are the same
// forbidden routes as /admin and /mobilidade. Normalization applies ONLY to
// leak detection; canonical/required-path checks keep the exact pathname.
function normalizePathnameForLeakCheck(pathname) {
  const segments = [];
  for (const rawSegment of pathname.split("/")) {
    let segment = rawSegment;
    for (let pass = 0; pass < 3 && /%[0-9a-fA-F]{2}/.test(segment); pass += 1) {
      try {
        const decoded = decodeURIComponent(segment);
        if (decoded === segment) break;
        segment = decoded;
      } catch {
        break;
      }
    }
    for (const part of segment.toLowerCase().split(/[\\/]/)) {
      if (!part || part === ".") continue;
      if (part === "..") {
        segments.pop();
        continue;
      }
      segments.push(part);
    }
  }
  return `/${segments.join("/")}`;
}

function parseUrlset(rawContents, label) {
  const contents = stripXmlComments(rawContents);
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
  const rootSitemap = stripXmlComments(
    readRequiredFile(sitemapPath, "sitemap root"),
  );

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

  const leakPathname = normalizePathnameForLeakCheck(pathname);
  const leakedPrefix = NON_INDEXABLE_PREFIXES.find(
    (prefix) =>
      leakPathname === prefix || leakPathname.startsWith(`${prefix}/`),
  );
  if (leakedPrefix) {
    throw new Error(`non-indexable route leaked into sitemap: ${pathname}`);
  }

  const segments = leakPathname.split("/").filter(Boolean);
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
// Robots e validado por grupo, nao por presenca global de linhas: um
// "Allow: /" num grupo especifico nao satisfaz o grupo "*", e um grupo
// especifico sem os Disallow obrigatorios anula os do "*" para aquele bot.
function robotsPatternMatches(pattern, pathname) {
  const anchored = pattern.endsWith("$");
  const body = anchored ? pattern.slice(0, -1) : pattern;
  const source = body
    .split("*")
    .map((part) => part.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"))
    .join(".*");
  return new RegExp(`^${source}${anchored ? "$" : ""}`).test(pathname);
}

function parseRobots(contents) {
  const groups = new Map(); // agente (minusculo) -> { allows, disallows }
  const sitemapDirectives = [];
  let currentAgents = null;
  let currentHasRules = false;

  for (const rawLine of contents.split(/\r?\n/)) {
    const line = rawLine.replace(/#.*$/, "").trim();
    if (!line) continue;
    const separator = line.indexOf(":");
    if (separator <= 0) {
      throw new Error(`robots.txt has a malformed line: ${rawLine.trim()}`);
    }
    const field = line.slice(0, separator).trim().toLowerCase();
    const value = line.slice(separator + 1).trim();

    if (field === "sitemap") {
      sitemapDirectives.push(value);
      continue;
    }
    if (field === "user-agent") {
      if (!/^[^\s:]+$/.test(value)) {
        throw new Error(`robots.txt has an invalid user-agent: ${value}`);
      }
      if (currentAgents === null || currentHasRules) {
        currentAgents = [];
        currentHasRules = false;
      }
      const agent = value.toLowerCase();
      if (!groups.has(agent)) groups.set(agent, { allows: [], disallows: [] });
      currentAgents.push(agent);
      continue;
    }
    if (!["allow", "disallow", "crawl-delay"].includes(field)) {
      throw new Error(`robots.txt has an unsupported directive: ${field}`);
    }
    if (currentAgents === null) {
      throw new Error(`robots.txt has ${field} outside any user-agent group`);
    }
    currentHasRules = true;
    if (field === "crawl-delay") {
      if (!/^\d+(\.\d+)?$/.test(value)) {
        throw new Error(`robots.txt has an invalid crawl-delay: ${value}`);
      }
      continue;
    }
    if (value === "") continue; // regra vazia nao restringe nada (RFC 9309)
    if (!value.startsWith("/")) {
      throw new Error(`robots.txt ${field} pattern must start with /: ${value}`);
    }
    for (const agent of currentAgents) {
      groups.get(agent)[field === "allow" ? "allows" : "disallows"].push(value);
    }
  }
  return { groups, sitemapDirectives };
}

const { groups: robotsGroups, sitemapDirectives } = parseRobots(robots);

const canonicalSitemapDirective = `${CANONICAL_ORIGIN}/sitemap.xml`;
if (
  sitemapDirectives.length !== 1 ||
  sitemapDirectives[0] !== canonicalSitemapDirective
) {
  throw new Error(
    `robots.txt must declare exactly one Sitemap directive: ${canonicalSitemapDirective}`,
  );
}

const wildcardGroup = robotsGroups.get("*");
if (!wildcardGroup) {
  throw new Error("robots.txt is missing the wildcard user-agent group");
}
if (!wildcardGroup.allows.includes("/")) {
  throw new Error("robots.txt wildcard group is missing Allow: /");
}

for (const [agent, group] of robotsGroups) {
  // Grupo totalmente bloqueado: "Disallow: /" sem nenhum Allow (Allow: /
  // empataria e venceria). Nao precisa repetir os Disallow obrigatorios.
  const fullyBlocked =
    group.disallows.includes("/") && group.allows.length === 0;
  if (fullyBlocked) {
    if (agent === "*") {
      throw new Error("robots.txt wildcard group blocks the whole site");
    }
    continue;
  }
  for (const requiredDisallow of REQUIRED_ROBOTS_DISALLOWS) {
    if (!group.disallows.includes(requiredDisallow)) {
      throw new Error(
        `robots.txt group ${agent} is missing Disallow: ${requiredDisallow} ` +
          "(a specific group replaces the wildcard group for that crawler)",
      );
    }
  }
  // Unico Allow permitido e a raiz: qualquer outro reabriria, por regra
  // mais longa, area coberta pelos Disallow obrigatorios.
  for (const allow of group.allows) {
    if (allow !== "/") {
      throw new Error(
        `robots.txt group ${agent} has a non-root Allow that may reopen ` +
          `a protected area: ${allow}`,
      );
    }
  }
  for (const disallow of group.disallows) {
    const blockedRequiredPath = REQUIRED_PATHS.find((requiredPath) =>
      robotsPatternMatches(disallow, requiredPath),
    );
    if (blockedRequiredPath) {
      throw new Error(
        `robots.txt group ${agent} blocks required path ${blockedRequiredPath} ` +
          `with Disallow: ${disallow}`,
      );
    }
  }
}
if (/localhost|127\.0\.0\.1|ordax/i.test(robots)) {
  throw new Error("robots.txt contains a non-production host or legacy marker");
}

// Committed snapshot integrity: the build consumes public/sitemap.xml as a
// versioned snapshot refreshed outside the build (#305). The manifest must
// describe exactly the files being validated, from the remote source.
// Manifest vive em tools/release/ da arvore validada (pai do target
// public/dist), nao ao lado deste script: fixture tmp com public/ proprio
// precisa validar o manifest dela, e rodar de outra arvore reprova
// fail-closed em vez de aprovar com o manifest do repo.
const manifestPath = path.resolve(
  path.dirname(targetRoot),
  "tools/release/sitemap-snapshot.json",
);
function validateSnapshotManifest() {
  if (!fs.existsSync(manifestPath)) {
    throw new Error(
      `sitemap snapshot manifest is missing: ${manifestPath}; ` +
        "run npm run refresh:sitemap-snapshot and commit both files",
    );
  }
  let manifest;
  try {
    manifest = JSON.parse(fs.readFileSync(manifestPath, "utf8"));
  } catch (error) {
    throw new Error(
      `sitemap snapshot manifest is not valid JSON: ${manifestPath} (${error.message})`,
    );
  }
  if (!Array.isArray(manifest.files) || manifest.files.length === 0) {
    throw new Error(
      "sitemap snapshot manifest files is missing or empty; " +
        "run npm run refresh:sitemap-snapshot and commit both files",
    );
  }
  if (
    !manifest.files.some(
      (file) => file && path.basename(String(file.path ?? "")) === "sitemap.xml",
    )
  ) {
    throw new Error(
      "sitemap snapshot manifest does not describe sitemap.xml; " +
        "run npm run refresh:sitemap-snapshot and commit both files",
    );
  }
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
  const expectedByPath = new Map(
    validatedFiles.map((file) => [`public/${file.relativePath}`, file]),
  );
  const seenPaths = new Set();
  for (const file of manifest.files) {
    if (!file?.path || typeof file.sha256 !== "string") {
      throw new Error("sitemap snapshot manifest contains an invalid file entry");
    }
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

validateSnapshotManifest();

console.log(
  indexedFiles > 0
    ? `[sitemap] ${target}: valid index (${indexedFiles} files, ${urls.length} URLs)`
    : `[sitemap] ${target}: valid (${urls.length} URLs)`,
);
