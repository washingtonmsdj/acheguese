/**
 * Validate Security Configuration (SSOT)
 *
 * Fail-closed: any divergence between the security SSOT
 * (src/shared/config/security.config.ts) and the materialized
 * vercel.json headers is an error, never a warning. A missing or
 * unreadable input is an error too (error != empty).
 *
 * Usage:
 *   npm run security:config:validate [-- <root>]
 *
 * The optional root exists only for test fixtures; by default the
 * repository root is derived from this file, never from the cwd.
 *
 * @security-critical
 */

import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";
import {
  validateCSPConfig,
  getSecurityConfigSummary,
  SECURITY_DOMAINS,
  CSP_DIRECTIVES,
  SECURITY_HEADERS,
  CACHE_HEADERS,
  SECURITY_AUDIT_LOG,
} from "../../src/shared/config/security.config";

export interface SecurityConfigValidation {
  errors: string[];
  warnings: string[];
}

const GLOBAL_SOURCE = "/(.*)";
const COMPONENTS_TO_CHECK = [
  "src/shared/components/security/SafeHtml.tsx",
  "src/shared/components/security/SafeLink.tsx",
  "src/shared/components/security/SafeImage.tsx",
];
// A second, divergent CSP channel must never appear next to the SSOT one.
const FORBIDDEN_HEADER_KEYS = new Set(["content-security-policy-report-only"]);
const HARDCODED_CONFIG_RE =
  /\b(?:const|let|var)\s+(?:ALLOWED|BLOCKED)_\w*\s*(?::[^=;]+)?=/;

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

/** Strict YYYY-MM-DD calendar date -> UTC millis, or null when invalid. */
function parseAuditDate(value: unknown): number | null {
  if (typeof value !== "string") return null;
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!match) return null;
  const [year, month, day] = match.slice(1).map(Number);
  const millis = Date.UTC(year, month - 1, day);
  const parsed = new Date(millis);
  const roundTrips =
    parsed.getUTCFullYear() === year &&
    parsed.getUTCMonth() === month - 1 &&
    parsed.getUTCDate() === day;
  return roundTrips ? millis : null;
}

interface HeaderEntry {
  key: string;
  value: string;
}

interface HeaderBlock {
  source: string;
  headers: HeaderEntry[];
}

function readVercelHeaderBlocks(
  root: string,
  errors: string[],
): HeaderBlock[] | null {
  const vercelJsonPath = path.join(root, "vercel.json");
  let stat: fs.Stats;
  try {
    stat = fs.lstatSync(vercelJsonPath);
  } catch {
    errors.push("vercel.json not found - run npm run generate:vercel");
    return null;
  }
  if (stat.isSymbolicLink() || !stat.isFile()) {
    errors.push("vercel.json is not a regular file");
    return null;
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(fs.readFileSync(vercelJsonPath, "utf-8"));
  } catch {
    errors.push("Failed to parse vercel.json");
    return null;
  }
  if (!isPlainObject(parsed) || !Array.isArray(parsed.headers)) {
    errors.push("vercel.json headers is not an array");
    return null;
  }
  if (parsed.headers.length === 0) {
    errors.push("vercel.json declares no header blocks");
    return null;
  }

  const blocks: HeaderBlock[] = [];
  parsed.headers.forEach((rawBlock, blockIndex) => {
    if (
      !isPlainObject(rawBlock) ||
      typeof rawBlock.source !== "string" ||
      rawBlock.source.trim() === "" ||
      !Array.isArray(rawBlock.headers) ||
      rawBlock.headers.length === 0
    ) {
      errors.push(`vercel.json header block #${blockIndex} is malformed`);
      return;
    }
    const headers: HeaderEntry[] = [];
    const seenKeys = new Set<string>();
    rawBlock.headers.forEach((rawHeader, headerIndex) => {
      if (
        !isPlainObject(rawHeader) ||
        typeof rawHeader.key !== "string" ||
        rawHeader.key.trim() === "" ||
        typeof rawHeader.value !== "string" ||
        rawHeader.value.trim() === ""
      ) {
        errors.push(
          `vercel.json header #${headerIndex} in block ${rawBlock.source} is malformed`,
        );
        return;
      }
      const normalizedKey = rawHeader.key.toLowerCase();
      if (seenKeys.has(normalizedKey)) {
        errors.push(
          `vercel.json block ${rawBlock.source} duplicates header ${rawHeader.key}`,
        );
        return;
      }
      seenKeys.add(normalizedKey);
      headers.push({ key: rawHeader.key, value: rawHeader.value });
    });
    blocks.push({ source: rawBlock.source, headers });
  });
  return blocks;
}

function validateVercelHeaders(
  root: string,
  errors: string[],
  isDev: boolean,
): void {
  const blocks = readVercelHeaderBlocks(root, errors);
  if (!blocks) return;

  const securityKeys = new Map(
    Object.keys(SECURITY_HEADERS).map((key) => [key.toLowerCase(), key]),
  );

  // No block may smuggle a divergent security header past the global one:
  // Vercel merges matching blocks, so a weaker CSP/X-Frame-Options in any
  // other block (any casing) would silently override or duplicate the SSOT.
  for (const block of blocks) {
    for (const header of block.headers) {
      const normalizedKey = header.key.toLowerCase();
      if (FORBIDDEN_HEADER_KEYS.has(normalizedKey)) {
        errors.push(
          `vercel.json block ${block.source} declares forbidden header ${header.key}`,
        );
      } else if (
        block.source !== GLOBAL_SOURCE &&
        securityKeys.has(normalizedKey)
      ) {
        errors.push(
          `vercel.json block ${block.source} redeclares security header ${header.key} outside the global block`,
        );
      }
    }
  }

  const globalBlocks = blocks.filter((block) => block.source === GLOBAL_SOURCE);
  if (globalBlocks.length !== 1) {
    errors.push(
      `vercel.json must declare exactly one global header block ${GLOBAL_SOURCE} (found ${globalBlocks.length})`,
    );
  } else {
    const globalHeaders = new Map(
      globalBlocks[0].headers.map((header) => [
        header.key.toLowerCase(),
        header,
      ]),
    );
    for (const [key, expectedValue] of Object.entries(SECURITY_HEADERS)) {
      const actual = globalHeaders.get(key.toLowerCase());
      if (!actual) {
        errors.push(`vercel.json global block is missing header ${key}`);
      } else if (actual.key !== key || actual.value !== expectedValue) {
        errors.push(
          `vercel.json header ${key} is out of sync with security SSOT`,
        );
      }
    }
    const materializedCsp = globalHeaders.get("content-security-policy");
    const scriptSrc = materializedCsp?.value
      .split(";")
      .map((directive) => directive.trim())
      .find((directive) => directive.startsWith("script-src "));
    for (const dangerous of ["'unsafe-inline'", "'unsafe-eval'"]) {
      if (!isDev && scriptSrc?.split(/\s+/).includes(dangerous)) {
        errors.push(
          `vercel.json CSP script-src contains forbidden ${dangerous}`,
        );
      }
    }
    for (const header of globalBlocks[0].headers) {
      if (!securityKeys.has(header.key.toLowerCase())) {
        errors.push(
          `vercel.json global block declares header ${header.key} absent from security SSOT`,
        );
      }
    }
  }

  // Cache headers are materialized from the same SSOT by
  // tools/security/generate-vercel-config.ts; drift there is drift too.
  for (const cache of Object.values(CACHE_HEADERS)) {
    const matching = blocks.filter((block) => block.source === cache.pattern);
    if (matching.length !== 1) {
      errors.push(
        `vercel.json must declare exactly one cache block ${cache.pattern} (found ${matching.length})`,
      );
      continue;
    }
    const actual = new Map(
      matching[0].headers.map((header) => [header.key, header.value]),
    );
    const expected = Object.entries(cache.headers);
    if (
      actual.size !== expected.length ||
      expected.some(([key, value]) => actual.get(key) !== value)
    ) {
      errors.push(
        `vercel.json cache block ${cache.pattern} is out of sync with security SSOT`,
      );
    }
  }
}

export function validateSecurityConfig(
  root: string,
  options: { today?: Date; isDev?: boolean } = {},
): SecurityConfigValidation {
  const today = options.today ?? new Date();
  const errors: string[] = [];
  const warnings: string[] = [];

  // 1. CSP configuration: errors from the SSOT validator are errors here.
  const cspValidation = validateCSPConfig();
  if (!cspValidation.valid) {
    errors.push(...cspValidation.errors);
  }

  // 2. Dangerous script-src values never pass as a warning. The SSOT
  //    only carries them under Vite DEV (never under the tsx CLI gate);
  //    the materialized vercel.json CSP is checked unconditionally in
  //    validateVercelHeaders.
  const isDev =
    options.isDev ??
    Boolean((import.meta as { env?: { DEV?: boolean } }).env?.DEV);
  if (!isDev) {
    for (const dangerous of ["'unsafe-inline'", "'unsafe-eval'"]) {
      if (CSP_DIRECTIVES["script-src"]?.includes(dangerous as never)) {
        errors.push(`${dangerous} in script-src is forbidden`);
      }
    }
  }

  // 3. Every allowlisted domain must carry its documentation.
  for (const [key, domain] of Object.entries(SECURITY_DOMAINS)) {
    if (
      !domain.purpose?.trim() ||
      !domain.risk?.trim() ||
      !domain.justification?.trim()
    ) {
      errors.push(`Domain ${key} is not fully documented`);
    }
  }
  if (Object.keys(SECURITY_DOMAINS).length === 0) {
    errors.push("SECURITY_DOMAINS is empty");
  }

  // 4. Audit log dates must be real calendar dates; an overdue review
  //    blocks instead of warning forever.
  const lastReview = parseAuditDate(SECURITY_AUDIT_LOG.lastReview);
  const nextReview = parseAuditDate(SECURITY_AUDIT_LOG.nextReview);
  if (lastReview === null || nextReview === null) {
    errors.push("Security audit log has an invalid review date");
  } else if (nextReview < lastReview) {
    errors.push("Security audit next review precedes the last review");
  } else {
    const todayUtc = Date.UTC(
      today.getFullYear(),
      today.getMonth(),
      today.getDate(),
    );
    if (todayUtc > nextReview) {
      errors.push(
        `Security audit is overdue (last review ${SECURITY_AUDIT_LOG.lastReview}, next review ${SECURITY_AUDIT_LOG.nextReview})`,
      );
    }
  }

  // 5. vercel.json must materialize the SSOT headers exactly.
  validateVercelHeaders(root, errors, isDev);

  // 6. Security components must exist and must not grow local allowlists.
  for (const filePath of COMPONENTS_TO_CHECK) {
    const fullPath = path.join(root, filePath);
    let content: string;
    try {
      const stat = fs.lstatSync(fullPath);
      if (stat.isSymbolicLink() || !stat.isFile()) {
        errors.push(`Security component ${filePath} is not a regular file`);
        continue;
      }
      content = fs.readFileSync(fullPath, "utf-8");
    } catch {
      errors.push(`Security component ${filePath} is missing or unreadable`);
      continue;
    }
    if (HARDCODED_CONFIG_RE.test(content)) {
      errors.push(`Hardcoded security config in ${filePath} - use the SSOT`);
    }
  }

  return { errors, warnings };
}

function main(argv: string[]): number {
  if (argv.length > 1) {
    console.error("Usage: validate-security-config.ts [<root>]");
    return 2;
  }
  const root = argv[0]
    ? path.resolve(argv[0])
    : path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");

  console.log("🔒 Validating Security Configuration (SSOT)...\n");
  const { errors, warnings } = validateSecurityConfig(root);
  const summary = getSecurityConfigSummary();
  console.log(
    `📈 Version ${summary.version}, ${summary.totalDomains} domains, ` +
      `${summary.cspDirectives} CSP directives, ${summary.securityHeaders} security headers`,
  );
  console.log(`   Last review: ${SECURITY_AUDIT_LOG.lastReview}`);
  console.log(`   Next review: ${SECURITY_AUDIT_LOG.nextReview}`);

  if (warnings.length > 0) {
    console.log("\n⚠️  WARNINGS:");
    warnings.forEach((warning) => console.log(`   - ${warning}`));
  }
  if (errors.length > 0) {
    console.log("\n❌ ERRORS:");
    errors.forEach((error) => console.log(`   - ${error}`));
    console.log("\n❌ VALIDATION FAILED");
    return 1;
  }
  console.log("\n✅ VALIDATION PASSED");
  return 0;
}

const invokedPath = process.argv[1] ? path.resolve(process.argv[1]) : "";
if (invokedPath === fileURLToPath(import.meta.url)) {
  process.exit(main(process.argv.slice(2)));
}
