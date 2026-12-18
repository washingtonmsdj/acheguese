#!/usr/bin/env node
/**
 * SSOT Compliance Checker (check:ssot, pre-commit)
 *
 * Fail-closed: direct Supabase table queries to protected tables outside the
 * service/repository layer (or the table's exact owner files), and any direct
 * Supabase access from UI/utility layers, are violations. Detection is AST
 * based (typescript compiler), so spelling variants (backtick, concatenation,
 * template, element access, optional chain, unicode escapes, comments between
 * tokens, const-bound table names) cannot evade it, and comments/strings
 * cannot create false positives. A missing/empty/unreadable src tree, a
 * symlink, a parse error or a stale owner registry entry is a violation,
 * never a silent pass.
 *
 * Usage: npm run check:ssot   (optional argv[2] = root, for test fixtures)
 */

import { lstatSync, readdirSync, readFileSync } from 'fs';
import { dirname, join, relative, resolve, sep } from 'path';
import { fileURLToPath } from 'url';
import ts from 'typescript';

const scriptRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
const rootDir = process.argv[2] ? resolve(process.argv[2]) : scriptRoot;

/**
 * Protected table -> exact owner files (relative to repo root). Every owner
 * must exist; a stale entry fails the gate instead of authorizing a phantom.
 * Single source: the protected set is exactly the keys of this registry.
 */
const TABLE_OWNERS: Record<string, string[]> = {
  locations: [
    'src/core/location/services/LocationService.ts',
    'src/core/geospatial/repositories/GeospatialRepositorySupabase.ts',
  ],
  profiles: [
    'src/core/profiles/services/ProfileService.ts',
    'src/core/infrastructure/database/repositories/ProfileRepository.ts',
  ],
  business_data: ['src/core/business/services/BusinessService.ts'],
  professional_data: ['src/core/professional/services/ProfessionalService.ts'],
  driver_data: [
    'src/core/mobility/services/MobilityRuntimeService.ts',
    'src/core/mobility/services/MobilityServiceDriverQueries.ts',
    'src/core/mobility/services/DriverService.ts',
    'src/core/mobility/services/mobility.queries.ts',
  ],
  ride_requests: [
    'src/core/mobility/services/RideService.ts',
    'src/core/mobility/services/mobility.ride-read-queries.ts',
  ],
  posts: ['src/core/posts/services/PostService.ts'],
  comments: ['src/core/comments/services/CommentService.ts'],
  classifieds: [
    'src/core/classifieds/services/ClassifiedService.ts',
    'src/core/classifieds/services/ClassifiedUrlService.ts',
    'src/core/infrastructure/database/repositories/ClassifiedRepository.ts',
  ],
  events: ['src/core/community-events/services/EventMutationService.ts'],
  reviews: ['src/core/reviews/services/ReviewsService.ts'],
  user_subscriptions: [
    'src/core/billing/services/SubscriptionService.ts',
    'src/core/billing/BusinessSubscriptionService.ts',
  ],
  menu_categories: ['src/core/business/services/MenuService.ts'],
  menu_items: ['src/core/business/services/MenuService.ts'],
  tourist_points: [
    'src/core/guide/tourist-points/services/TouristPointService.ts',
  ],
  community_memberships: [
    'src/core/community-experience/repositories/CommunityMembershipRepository.ts',
    'src/core/community-experience/services/CommunityMembershipService.ts',
  ],
  community_entity_links: [
    'src/core/community-experience/repositories/CommunityEntityLinkRepository.ts',
    'src/core/community-experience/services/CommunityEntityLinkService.ts',
  ],
  business_slug_history: [
    'src/core/business/services/BusinessService.ts',
    'src/core/public-identity/adapters/BusinessIdentityAdapter.ts',
  ],
  professional_slug_history: [
    'src/core/professional/services/ProfessionalService.ts',
    'src/core/public-identity/adapters/ProfessionalIdentityAdapter.ts',
  ],
  profile_username_history: [
    'src/core/profiles/services/ProfileService.ts',
    'src/core/public-identity/adapters/ProfileIdentityAdapter.ts',
  ],
  profile_members: ['src/core/profiles/services/ProfileService.ts'],
  business_views: ['src/core/business/services/BusinessService.ts'],
  business_claims: [
    'src/core/business/services/BusinessClaimService.ts',
    'src/core/business/services/business.admin.ts',
  ],
  business_gallery: [
    'src/core/business/services/BusinessGalleryService.ts',
    'src/core/business/services/business.queries.ts',
  ],
  business_products: [
    'src/core/business/services/businessCatalogService.ts',
    'src/core/business/services/business.queries.ts',
  ],
  business_services: [
    'src/core/business/services/businessCatalogService.ts',
    'src/core/business/services/business.queries.ts',
  ],
};

const SOURCE_EXTENSIONS = new Set(['.ts', '.tsx', '.mts', '.cts', '.js', '.jsx', '.mjs', '.cjs']);
const BOUNDARY_SEGMENTS = new Set(['hooks', 'components', 'pages', 'utils']);
const SUPABASE_METHODS = new Set(['from', 'rpc', 'channel', 'functions', 'auth', 'storage', 'removeChannel']);

interface Violation {
  file: string;
  line: number;
  table: string;
  message: string;
}

const violations: Violation[] = [];
const add = (file: string, line: number, table: string, message: string) =>
  violations.push({ file, line, table, message });

const toPosix = (p: string) => p.split(sep).join('/');
const segmentsOf = (relPosix: string) => relPosix.split('/').filter(Boolean);

function isTestFile(relPosix: string): boolean {
  const segs = segmentsOf(relPosix);
  const base = segs[segs.length - 1] ?? '';
  return segs.includes('__tests__') || /\.(test|spec)\.[^.]+$/.test(base);
}

/** Service/repository layer, but never when nested under a UI/utility dir. */
function isAllowedLayer(relPosix: string): boolean {
  const segs = segmentsOf(relPosix);
  if (segs.some((s) => BOUNDARY_SEGMENTS.has(s))) return false;
  if (segs.includes('services') || segs.includes('repositories')) return true;
  const idx = segs.indexOf('integrations');
  return idx >= 0 && segs[idx + 1] === 'supabase';
}

function isBoundaryFile(relPosix: string): boolean {
  return segmentsOf(relPosix).some((s) => BOUNDARY_SEGMENTS.has(s));
}

/** Resolve a string-valued expression statically, or return null. */
function resolveString(node: ts.Node, consts: Map<string, string>): string | null {
  if (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node)) return node.text;
  if (ts.isTemplateExpression(node)) {
    let out = node.head.text;
    for (const span of node.templateSpans) {
      const part = resolveString(span.expression, consts);
      if (part === null) return null;
      out += part + span.literal.text;
    }
    return out;
  }
  if (ts.isBinaryExpression(node) && node.operatorToken.kind === ts.SyntaxKind.PlusToken) {
    const left = resolveString(node.left, consts);
    const right = resolveString(node.right, consts);
    return left === null || right === null ? null : left + right;
  }
  if (ts.isParenthesizedExpression(node)) return resolveString(node.expression, consts);
  if (ts.isAsExpression(node) || ts.isSatisfiesExpression(node)) return resolveString(node.expression, consts);
  if (ts.isIdentifier(node)) return consts.get(node.text) ?? null;
  if (
    ts.isPropertyAccessExpression(node) &&
    ts.isIdentifier(node.expression)
  ) {
    return consts.get(`${node.expression.text}.${node.name.text}`) ?? null;
  }
  return null;
}

function collectConsts(sf: ts.SourceFile): Map<string, string> {
  const consts = new Map<string, string>();
  const visit = (node: ts.Node): void => {
    if (ts.isVariableDeclaration(node) && node.initializer) {
      if (ts.isIdentifier(node.name)) {
        const value = resolveString(node.initializer, consts);
        if (value !== null) consts.set(node.name.text, value);
      }
      if (ts.isObjectLiteralExpression(node.initializer) && ts.isIdentifier(node.name)) {
        for (const prop of node.initializer.properties) {
          if (ts.isPropertyAssignment(prop)) {
            const value = resolveString(prop.initializer, consts);
            if (value !== null) consts.set(`${node.name.text}.${prop.name.getText(sf)}`, value);
          }
        }
      }
    }
    ts.forEachChild(node, visit);
  };
  visit(sf);
  return consts;
}

/** Does a module specifier point at src/integrations/supabase (any spelling)? */
function isSupabaseSpecifier(spec: string, relPosix: string): boolean {
  const clean = spec.replace(/\\/g, '/');
  if (clean === '@/integrations/supabase' || clean.startsWith('@/integrations/supabase/')) return true;
  if (clean.startsWith('.')) {
    const dir = segmentsOf(relPosix).slice(0, -1);
    const out: string[] = [...dir];
    for (const part of clean.split('/')) {
      if (part === '.' || part === '') continue;
      if (part === '..') out.pop();
      else out.push(part);
    }
    const joined = out.join('/');
    return joined === 'src/integrations/supabase' || joined.startsWith('src/integrations/supabase/');
  }
  return clean === 'src/integrations/supabase' || clean.startsWith('src/integrations/supabase/');
}

/** Parameter annotated with a union of string literals: provable table set. */
function collectParamUnions(sf: ts.SourceFile): Map<string, string[]> {
  const unions = new Map<string, string[]>();
  const visit = (node: ts.Node): void => {
    if ((ts.isFunctionDeclaration(node) || ts.isMethodDeclaration(node) ||
         ts.isArrowFunction(node) || ts.isFunctionExpression(node))) {
      for (const param of node.parameters) {
        if (!ts.isIdentifier(param.name) || !param.type) continue;
        const types = ts.isUnionTypeNode(param.type) ? [...param.type.types] : [param.type];
        const values: string[] = [];
        let allLiteral = types.length > 0;
        for (const t of types) {
          if (ts.isLiteralTypeNode(t) && ts.isStringLiteral(t.literal)) values.push(t.literal.text);
          else { allLiteral = false; break; }
        }
        if (allLiteral) unions.set(param.name.text, values);
      }
    }
    ts.forEachChild(node, visit);
  };
  visit(sf);
  return unions;
}

function checkFile(relPosix: string, content: string): void {
  const kind = relPosix.endsWith('.tsx') || relPosix.endsWith('.jsx')
    ? ts.ScriptKind.TSX
    : relPosix.endsWith('.js') || relPosix.endsWith('.mjs') || relPosix.endsWith('.cjs')
      ? ts.ScriptKind.JS
      : ts.ScriptKind.TS;
  const sf = ts.createSourceFile(relPosix, content, ts.ScriptTarget.Latest, false, kind);
  const parseErrors = (sf as unknown as { parseDiagnostics?: ts.DiagnosticWithLocation[] }).parseDiagnostics ?? [];
  if (parseErrors.length > 0) {
    add(relPosix, 1, 'parse_error', `Unparseable source file (${parseErrors.length} parse error(s)); cannot prove compliance.`);
    return;
  }

  const consts = collectConsts(sf);
  const paramUnions = collectParamUnions(sf);
  const boundary = isBoundaryFile(relPosix);
  const allowedLayer = isAllowedLayer(relPosix);
  const supabaseBindings = new Set<string>(['supabase']);
  const lineOf = (node: ts.Node) => sf.getLineAndCharacterOfPosition(node.getStart(sf)).line + 1;

  const checkSpecifier = (spec: string, node: ts.Node) => {
    if (boundary && isSupabaseSpecifier(spec, relPosix)) {
      add(relPosix, lineOf(node), 'layer_boundary',
        'Direct Supabase import in UI/utility layer. Route data access through a service.');
    }
  };

  const visit = (node: ts.Node): void => {
    // Imports / re-exports / dynamic import / require of the supabase client.
    if (ts.isImportDeclaration(node) || ts.isExportDeclaration(node)) {
      const spec = node.moduleSpecifier && resolveString(node.moduleSpecifier, consts);
      if (spec !== null && spec !== undefined) {
        checkSpecifier(spec, node);
        if (isSupabaseSpecifier(spec, relPosix) && ts.isImportDeclaration(node) && node.importClause) {
          const clause = node.importClause;
          if (clause.name) supabaseBindings.add(clause.name.text);
          if (clause.namedBindings) {
            if (ts.isNamespaceImport(clause.namedBindings)) supabaseBindings.add(clause.namedBindings.name.text);
            else for (const el of clause.namedBindings.elements) supabaseBindings.add(el.name.text);
          }
        }
      } else if (boundary && node.moduleSpecifier) {
        add(relPosix, lineOf(node), 'layer_boundary', 'Non-literal module specifier in UI/utility layer; cannot prove it is not Supabase.');
      }
    }

    if (ts.isCallExpression(node)) {
      const callee = node.expression;
      // import('...') / require('...')
      if (callee.kind === ts.SyntaxKind.ImportKeyword ||
          (ts.isIdentifier(callee) && callee.text === 'require')) {
        const spec = node.arguments[0] ? resolveString(node.arguments[0], consts) : null;
        if (spec !== null) checkSpecifier(spec, node);
        else if (boundary) {
          add(relPosix, lineOf(node), 'layer_boundary', 'Dynamic import/require with non-literal specifier in UI/utility layer; cannot prove it is not Supabase.');
        }
      }

      // <receiver>.<method>(...) or <receiver>['<method>'](...)
      let method: string | null = null;
      let receiver: ts.Node | null = null;
      if (ts.isPropertyAccessExpression(callee)) {
        method = callee.name.text;
        receiver = callee.expression;
      } else if (ts.isElementAccessExpression(callee)) {
        method = resolveString(callee.argumentExpression, consts);
        receiver = callee.expression;
      }

      if (method !== null && receiver !== null && SUPABASE_METHODS.has(method)) {
        const receiverText = receiver.getText(sf);
        const receiverIsSupabase =
          (ts.isIdentifier(receiver) && supabaseBindings.has(receiver.text)) ||
          /(^|[.\s(])supabase\b/.test(receiverText);
        const isArrayFrom = method === 'from' && ts.isIdentifier(receiver) && receiver.text === 'Array';
        const arg = node.arguments[0];
        const table = arg ? resolveString(arg, consts) : null;

        const unionTables = table === null && arg && ts.isIdentifier(arg)
          ? paramUnions.get(arg.text) ?? null : null;
        if (!isArrayFrom && method === 'from') {
          if (table !== null && table in TABLE_OWNERS && !allowedLayer &&
              !TABLE_OWNERS[table].includes(relPosix)) {
            add(relPosix, lineOf(node), table,
              `Direct query to protected table '${table}' outside its owner/service layer.`);
          } else if (unionTables !== null && !allowedLayer &&
              unionTables.some((t) => t in TABLE_OWNERS && !TABLE_OWNERS[t].includes(relPosix))) {
            add(relPosix, lineOf(node), 'dynamic_table',
              `Supabase .from() union includes a protected table (${unionTables.join(' | ')}) outside its owner/service layer.`);
          } else if (table === null && unionTables === null && receiverIsSupabase && !allowedLayer) {
            add(relPosix, lineOf(node), 'dynamic_table',
              'Supabase .from() with non-literal table outside the service layer; cannot prove it is not protected.');
          }
        }

        if (boundary && !isArrayFrom &&
            (receiverIsSupabase || (['from', 'rpc', 'channel'].includes(method) && table !== null))) {
          // Avoid double-reporting the protected-table violation above.
          const already = table !== null && table in TABLE_OWNERS && !allowedLayer &&
            !TABLE_OWNERS[table].includes(relPosix);
          if (!already) {
            add(relPosix, lineOf(node), 'layer_boundary',
              'Direct Supabase access in UI/utility layer. Route data access through a service.');
          }
        }
      }
    }
    ts.forEachChild(node, visit);
  };
  visit(sf);
}

function scanDirectory(dir: string): number {
  let scanned = 0;
  let entries: string[];
  try {
    entries = readdirSync(dir);
  } catch (error) {
    add(toPosix(relative(rootDir, dir)) || '.', 0, 'scan_error', `Cannot read directory: ${(error as Error).message}`);
    return 0;
  }
  for (const entry of entries) {
    const full = join(dir, entry);
    const relPosix = toPosix(relative(rootDir, full));
    let stat;
    try {
      stat = lstatSync(full);
    } catch (error) {
      add(relPosix, 0, 'scan_error', `Cannot stat entry: ${(error as Error).message}`);
      continue;
    }
    if (stat.isSymbolicLink()) {
      add(relPosix, 0, 'symlink', 'Symlink inside src/ is not scannable; replace it with a real file.');
      continue;
    }
    if (stat.isDirectory()) {
      if (!['node_modules', '.git', 'dist', 'build', '.next'].includes(entry)) {
        scanned += scanDirectory(full);
      }
      continue;
    }
    if (!stat.isFile()) {
      add(relPosix, 0, 'scan_error', 'Non-regular file inside src/; cannot prove compliance.');
      continue;
    }
    const dot = entry.lastIndexOf('.');
    if (dot < 0 || !SOURCE_EXTENSIONS.has(entry.slice(dot))) continue;
    if (isTestFile(relPosix)) continue;
    let content: string;
    try {
      content = readFileSync(full, 'utf-8');
    } catch (error) {
      add(relPosix, 0, 'scan_error', `Cannot read file: ${(error as Error).message}`);
      continue;
    }
    scanned += 1;
    checkFile(relPosix, content);
  }
  return scanned;
}

function validateRegistry(): void {
  const seen = new Set<string>();
  for (const [table, owners] of Object.entries(TABLE_OWNERS)) {
    if (owners.length === 0) add('tools/architecture/check-ssot-compliance.ts', 0, table, `Protected table '${table}' has no owner.`);
    for (const owner of owners) {
      const key = `${table}:${owner}`;
      if (seen.has(key)) add(owner, 0, table, `Duplicate owner entry for '${table}'.`);
      seen.add(key);
      try {
        const stat = lstatSync(join(rootDir, owner));
        if (!stat.isFile() || stat.isSymbolicLink()) {
          add(owner, 0, table, `Owner of '${table}' is not a regular file.`);
        }
      } catch {
        add(owner, 0, table, `Owner of '${table}' does not exist; registry is stale.`);
      }
    }
  }
}

function main(): void {
  console.log('Scanning for SSOT violations...\n');
  const srcDir = join(rootDir, 'src');
  let srcOk = true;
  try {
    const stat = lstatSync(srcDir);
    if (!stat.isDirectory() || stat.isSymbolicLink()) srcOk = false;
  } catch {
    srcOk = false;
  }
  if (!srcOk) {
    add('src', 0, 'scan_error', `src/ missing or not a directory under ${rootDir}; refusing to pass.`);
  }
  const scanned = srcOk ? scanDirectory(srcDir) : 0;
  if (srcOk && scanned === 0) {
    add('src', 0, 'scan_error', 'No source files scanned; refusing to pass an empty tree.');
  }
  validateRegistry();

  if (violations.length === 0) {
    console.log(`No SSOT violations found (${scanned} files scanned).\n`);
    return;
  }
  console.log(`Found ${violations.length} violation(s) in ${scanned} scanned file(s)\n`);
  for (const v of violations) {
    console.log(`File: ${v.file}${v.line ? `:${v.line}` : ''} [${v.table}]`);
    console.log(`  ${v.message}\n`);
  }
  process.exit(1);
}

main();
