import { readFileSync, readdirSync, realpathSync, statSync } from 'fs';
import { join, posix, relative } from 'path';

interface DependencyNode {
  path: string;
  layer: string;
  module?: string;
  // Canonical internal targets (src-relative, extension/index stripped),
  // from EVERY specifier form: static import, re-export, dynamic import()
  // and require(), alias or relative.
  imports: string[];
  // Original specifiers that could not be verified (non-literal dynamic
  // import/require, or a target escaping src/). Fail-closed findings.
  unverifiable: string[];
  // Bare '@supabase/supabase-js' specifiers (direct client import).
  directSupabase: boolean;
  // Static alias imports only: the historical scope of cycle detection.
  // Cycles through relative/re-export/dynamic edges are a measured
  // pre-existing stock (see onda319b summary), not silently re-scoped here.
  cycleImports: string[];
}

interface ValidationResult {
  valid: boolean;
  errors: string[];
  warnings: string[];
  graph: Map<string, DependencyNode>;
  legacyImports?: Map<string, number>;
}

const LAYER_ORDER = {
  'integrations': 0,
  'shared': 1,
  'core': 2,
  'modules': 3,
  'app': 4
};

const ALLOWED_DEPENDENCIES: Record<string, string[]> = {
  'app': ['app', 'modules', 'core', 'shared'],
  'modules': ['modules', 'core', 'shared'],  // modules can import from same layer (different submodules via barrel exports)
  'core': ['core', 'integrations', 'shared'],  // core can import from core (different subsystems)
  'shared': ['shared'],  // shared can import from shared (UI components, utils, types)
  'integrations': ['integrations', 'shared']
};

const NORMALIZED_LAYER_ALIASES: Record<string, string> = {
  'assets': 'shared',
  'config': 'shared',
  // CSS global (accessibility-core/extensions) e ativo compartilhado, como assets;
  // o orcamento lazy e travado por root-entry-accessibility-css-performance.
  'styles': 'shared',
};

// Patterns match the NORMALIZED src-relative target (alias and relative
// forms, traversal resolved, extension and /index stripped), so the same
// dependency cannot change verdict by changing spelling.
const ALLOWED_IMPORT_PATH_EXCEPTIONS: Array<{
  from: string;
  to: string;
  patterns: RegExp[];
}> = [
  {
    // Integrations podem depender de contratos canonicos sem puxar implementacoes de negocio.
    from: 'integrations',
    to: 'core',
    patterns: [
      /^core\/maps\/types(?:\/.*)?$/,
      /^core\/routing\/types(?:\/.*)?$/,
      /^core\/location\/repositories\/ILocationRepository$/,
      /^core\/coverage$/,
    ],
  },
  {
    // G2 definiu launchScope/modules como owners canonicos de configuracao global em app.
    // lifecycleRegistry/productModuleRegistry sao os registros canonicos de ciclo de vida e de
    // habilitacao de modulos (isProductModuleEnabled/ProductModuleKey), consumidos pela politica
    // de SEO territorial do core. A excecao e nominal: nao liberar app/config/**.
    from: 'core',
    to: 'app',
    patterns: [
      /^app\/config\/launchScope$/,
      /^app\/config\/modules$/,
      /^app\/config\/lifecycleRegistry$/,
      /^app\/config\/productModuleRegistry$/,
    ],
  },
  {
    // Modules podem ler somente os contratos canonicos de launch scope (G2) e de ciclo
    // de vida de modulos (lifecycleRegistry: isProductModuleEnabled, gate das paginas).
    // Outros imports modules -> app continuam proibidos.
    from: 'modules',
    to: 'app',
    patterns: [
      /^app\/config\/launchScope$/,
      /^app\/config\/lifecycleRegistry$/,
    ],
  },
  {
    // App e a composition root: o shell registra os providers de mapa
    // (setupDefaultProviders) via dynamic import. Nominal: nao libera
    // integrations/** para app (supabase segue a regra de data boundary).
    from: 'app',
    to: 'integrations',
    patterns: [/^integrations\/maps$/],
  },
];

const FORBIDDEN_IMPORT_PATHS: Array<{
  pattern: RegExp;
  message: string;
  // The owning subtree itself may reference its own internals relatively.
  ownerPrefix?: string;
}> = [
  {
    pattern: /^core\/infrastructure\/supabase(?:\/.*)?$/,
    message: 'Use @/integrations/supabase as the single Supabase entrypoint',
  },
  {
    pattern:
      /^integrations\/supabase\/(?:supabase|types(?:\.generated)?|services\/supabaseHelpers)$/,
    message: 'Import Supabase client, generated types and helpers from @/integrations/supabase',
    ownerPrefix: 'integrations/supabase/',
  },
];

const LEGACY_TOP_LEVELS = new Set([
  'components', 'services', 'hooks', 'types', 'lib', 'contexts', 'stores', 'validation',
]);

const SOURCE_EXTENSIONS = ['.ts', '.tsx', '.mts', '.cts', '.js', '.jsx', '.mjs', '.cjs'];

const DATA_BOUNDARY_PATH_PATTERNS = [
  /\/services\//,
  /\/repositories\//,
  /\/adapters\//,
  /\/types\//,
  /\/scripts\//,
  /\/__tests__\//,
  /\.test\./,
  /\.spec\./,
  /(?:Service|Client)\.ts$/,
];

function isSupabaseEntrypointAllowedForFile(
  sourceLayer: string,
  sourceFile: string,
  importPath: string,
): boolean {
  if (importPath !== 'integrations/supabase') {
    return false;
  }

  if (!['app', 'modules'].includes(sourceLayer)) {
    return false;
  }

  return DATA_BOUNDARY_PATH_PATTERNS.some((pattern) => pattern.test(sourceFile));
}

function normalizeImportLayer(importLayer: string): string {
  return NORMALIZED_LAYER_ALIASES[importLayer] || importLayer;
}

function isAllowedImportPathException(
  sourceLayer: string,
  targetLayer: string,
  importPath: string
): boolean {
  return ALLOWED_IMPORT_PATH_EXCEPTIONS.some((rule) =>
    rule.from === sourceLayer &&
    rule.to === targetLayer &&
    rule.patterns.some((pattern) => pattern.test(importPath))
  );
}

// Layer is the FIRST path segment only. A nested directory named like a
// layer (core/app/..., shared/modules/...) must not reclassify the file
// into a more privileged layer. Root composition files (App.tsx, main.tsx)
// and dev previews are app; assets/config/styles are shared. Any other
// top-level is unknown and fails closed instead of being silently skipped.
function getLayer(filePath: string): string | null {
  const normalized = filePath.replace(/\\/g, '/');
  const first = normalized.split('/')[0];
  if (!normalized.includes('/')) return 'app';
  if (first === 'dev') return 'app';
  if (Object.prototype.hasOwnProperty.call(ALLOWED_DEPENDENCIES, first)) return first;
  return NORMALIZED_LAYER_ALIASES[first] ?? null;
}

function getModule(filePath: string): string | null {
  const normalized = filePath.replace(/\\/g, '/');
  const match = normalized.match(/^modules\/([^/]+)/);
  return match ? match[1] : null;
}

// Replace comment bodies with spaces, preserving strings/templates so a
// '//' or '/*' inside a literal cannot truncate or swallow real code on
// the same line (which previously hid imports from the scanner).
function stripComments(content: string): string {
  let out = '';
  let i = 0;
  while (i < content.length) {
    const ch = content[i];
    const next = content[i + 1] ?? '';
    if (ch === '/' && next === '/') {
      while (i < content.length && content[i] !== '\n') { out += ' '; i++; }
    } else if (ch === '/' && next === '*') {
      out += '  '; i += 2;
      while (i < content.length && !(content[i] === '*' && content[i + 1] === '/')) {
        out += content[i] === '\n' ? '\n' : ' '; i++;
      }
      if (i < content.length) { out += '  '; i += 2; }
    } else if (ch === "'" || ch === '"' || ch === '`') {
      const quote = ch;
      out += ch; i++;
      let braceDepth = 0;
      while (i < content.length) {
        const c = content[i];
        out += c; i++;
        if (c === '\\') {
          if (i < content.length) { out += content[i]; i++; }
        } else if (quote === '`' && c === '$' && content[i] === '{') {
          out += '{'; i++; braceDepth++;
        } else if (quote === '`' && c === '}' && braceDepth > 0) {
          braceDepth--;
        } else if (c === quote && braceDepth === 0) {
          break;
        } else if (quote !== '`' && c === '\n') {
          break;
        }
      }
    } else {
      out += ch; i++;
    }
  }
  return out;
}

interface ExtractedSpecifiers {
  // Every literal specifier, any form (static, re-export, dynamic, require).
  specifiers: string[];
  // Static `import ... from '...'` / side-effect imports only.
  staticSpecifiers: string[];
  // import()/require() whose argument is not a plain string literal or a
  // concatenation of string literals: unverifiable, fail-closed.
  unverifiable: string[];
}

function extractSpecifiers(content: string): ExtractedSpecifiers {
  const cleaned = stripComments(content);
  const specifiers: string[] = [];
  const staticSpecifiers: string[] = [];
  const unverifiable: string[] = [];

  const staticRegex =
    /\bimport\s*(?:type\s+)?(?:[\w$]+(?:\s*,\s*(?:\{[^}]*\}|\*\s+as\s+[\w$]+))?\s+from\s*|\{[^}]*\}\s*from\s*|\*\s*(?:as\s+[\w$]+\s*)?from\s*)?(['"])([^'"]+)\1/g;
  let match: RegExpExecArray | null;
  while ((match = staticRegex.exec(cleaned)) !== null) {
    specifiers.push(match[2]);
    staticSpecifiers.push(match[2]);
  }

  const exportRegex =
    /\bexport\s*(?:type\s+)?(?:\{[^}]*\}|\*)(?:\s+as\s+[\w$]+)?\s*from\s*(['"])([^'"]+)\1/g;
  while ((match = exportRegex.exec(cleaned)) !== null) {
    specifiers.push(match[2]);
  }

  // Dynamic import() / require(): parse the first argument. A plain literal
  // or concatenation of literals resolves; anything else is unverifiable.
  const callRegex = /\b(import|require)\s*\(/g;
  while ((match = callRegex.exec(cleaned)) !== null) {
    let rest = cleaned.slice(callRegex.lastIndex);
    let value = '';
    let literal = true;
    for (;;) {
      rest = rest.replace(/^\s+/, '');
      const lit = rest.match(/^(['"`])((?:\\.|(?!\1)[^\\])*)\1/);
      if (!lit || (lit[1] === '`' && lit[2].includes('${'))) { literal = false; break; }
      value += lit[2];
      rest = rest.slice(lit[0].length).replace(/^\s+/, '');
      if (rest.startsWith('+')) { rest = rest.slice(1); continue; }
      break;
    }
    if (literal && (rest.startsWith(')') || rest.startsWith(','))) {
      specifiers.push(value);
    } else {
      unverifiable.push(`${match[1]}(${rest.slice(0, 40).trim()}...)`);
    }
  }

  return { specifiers, staticSpecifiers, unverifiable };
}

// Normalize an internal specifier to its src-relative target, resolving
// alias, relative paths and traversal ('@/shared/../app/x' -> 'app/x'),
// stripping query/hash, source extension and trailing /index. Returns
// null for bare specifiers; targets escaping src/ keep their '../' prefix
// so the caller can fail closed.
function normalizeSpecifierTarget(specifier: string, sourceFile: string): string | null {
  const clean = specifier.split(/[?#]/)[0];
  let target: string;
  if (clean.startsWith('@/')) {
    target = posix.normalize(clean.slice(2));
  } else if (clean.startsWith('./') || clean.startsWith('../') || clean === '.' || clean === '..') {
    target = posix.normalize(posix.join(posix.dirname(sourceFile), clean));
  } else {
    return null;
  }
  target = target.replace(/\.(?:ts|tsx|mts|cts|js|jsx|mjs|cjs)$/, '');
  if (target.endsWith('/index')) target = target.slice(0, -'/index'.length);
  return target;
}

function getAllTypeScriptFiles(dir: string, baseDir: string = dir, seenDirs = new Set<string>()): string[] {
  // Fail closed: an unreadable/missing directory or entry throws instead
  // of yielding a smaller (or empty) graph that then reports PASSED.
  const realDir = realpathSync(dir);
  if (seenDirs.has(realDir)) return [];
  seenDirs.add(realDir);

  const files: string[] = [];
  for (const entry of readdirSync(dir)) {
    if (entry === 'node_modules' || entry === 'dist' || entry === '.git') continue;
    const fullPath = join(dir, entry);
    const stat = statSync(fullPath);
    if (stat.isDirectory()) {
      files.push(...getAllTypeScriptFiles(fullPath, baseDir, seenDirs));
    } else if (SOURCE_EXTENSIONS.some((ext) => entry.endsWith(ext))) {
      files.push(relative(baseDir, fullPath).replace(/\\/g, '/'));
    }
  }
  return files;
}

function buildDependencyGraph(srcDir: string): Map<string, DependencyNode> {
  const graph = new Map<string, DependencyNode>();
  const files = getAllTypeScriptFiles(srcDir);

  console.log(`Found ${files.length} TypeScript files`);
  if (files.length === 0) {
    throw new Error(`No source files found under ${srcDir}; refusing to report PASSED on an empty graph`);
  }

  for (const file of files) {
    const layer = getLayer(file);
    if (!layer) {
      throw new Error(`Unknown top-level layer for ${file}; classify it explicitly instead of skipping it`);
    }
    const content = readFileSync(join(srcDir, file), 'utf-8');
    const extracted = extractSpecifiers(content);

    const imports: string[] = [];
    const unverifiable = [...extracted.unverifiable];
    let directSupabase = false;
    for (const specifier of extracted.specifiers) {
      if (specifier === '@supabase/supabase-js' || specifier.startsWith('@supabase/supabase-js/')) {
        directSupabase = true;
        continue;
      }
      const target = normalizeSpecifierTarget(specifier, file);
      if (target === null) continue;
      if (target.startsWith('../')) {
        // Test helpers outside src/ are the only sanctioned escape.
        const isTest = /\.(?:test|spec)\.[^.]+$/.test(file) || file.includes('/__tests__/');
        if (!(isTest && target.startsWith('../tests/'))) {
          unverifiable.push(specifier);
        }
        continue;
      }
      imports.push(target);
    }

    const cycleImports = extracted.staticSpecifiers
      .filter((specifier) => specifier.startsWith('@/'))
      .map((specifier) => normalizeSpecifierTarget(specifier, file))
      .filter((target): target is string => target !== null && !target.startsWith('../'));

    graph.set(file, {
      path: file,
      layer,
      module: getModule(file),
      imports,
      unverifiable,
      directSupabase,
      cycleImports,
    });
  }

  return graph;
}

function resolveTargetFile(target: string, fileSet: Set<string>): string | null {
  const candidates = [
    `${target}.ts`,
    `${target}.tsx`,
    `${target}.mts`,
    `${target}.cts`,
    `${target}.js`,
    `${target}.jsx`,
    `${target}/index.ts`,
    `${target}/index.tsx`,
    `${target}/index.mts`,
    `${target}/index.js`,
    `${target}/index.jsx`,
  ];
  for (const candidate of candidates) {
    if (fileSet.has(candidate)) return candidate;
  }
  return null;
}

function buildAdjacency(graph: Map<string, DependencyNode>): Map<string, string[]> {
  const adjacency = new Map<string, string[]>();
  const fileSet = new Set(graph.keys());

  for (const [file, node] of graph.entries()) {
    const neighbors = new Set<string>();
    for (const importPath of node.cycleImports) {
      const resolved = resolveTargetFile(importPath, fileSet);
      if (resolved && resolved !== file) {
        neighbors.add(resolved);
      }
    }
    adjacency.set(file, [...neighbors]);
  }

  return adjacency;
}

function canonicalCycleKey(cycle: string[]): string {
  // cycle vem no formato [a,b,c,a]
  const body = cycle.slice(0, -1);
  if (body.length === 0) return '';

  const rotations: string[] = [];
  for (let i = 0; i < body.length; i++) {
    const rotated = [...body.slice(i), ...body.slice(0, i)];
    rotations.push(rotated.join('->'));
  }

  const reversedBody = [...body].reverse();
  for (let i = 0; i < reversedBody.length; i++) {
    const rotated = [...reversedBody.slice(i), ...reversedBody.slice(0, i)];
    rotations.push(rotated.join('->'));
  }

  rotations.sort();
  return rotations[0];
}

function detectCircularDependencies(graph: Map<string, DependencyNode>): string[][] {
  const adjacency = buildAdjacency(graph);
  const cycles: string[][] = [];
  const seenKeys = new Set<string>();
  const state = new Map<string, 0 | 1 | 2>(); // 0=unvisited, 1=visiting, 2=done
  const stack: string[] = [];
  const stackIndex = new Map<string, number>();

  function dfs(node: string): void {
    state.set(node, 1);
    stackIndex.set(node, stack.length);
    stack.push(node);

    const neighbors = adjacency.get(node) ?? [];
    for (const neighbor of neighbors) {
      const neighborState = state.get(neighbor) ?? 0;
      if (neighborState === 0) {
        dfs(neighbor);
        continue;
      }

      if (neighborState === 1) {
        const start = stackIndex.get(neighbor);
        if (start === undefined) continue;
        const cycle = [...stack.slice(start), neighbor];
        if (cycle.length > 2) {
          const key = canonicalCycleKey(cycle);
          if (!seenKeys.has(key)) {
            seenKeys.add(key);
            cycles.push(cycle);
          }
        }
      }
    }

    stack.pop();
    stackIndex.delete(node);
    state.set(node, 2);
  }

  for (const file of graph.keys()) {
    if ((state.get(file) ?? 0) === 0) {
      dfs(file);
    }
  }

  return cycles;
}

function validateDependencyRules(graph: Map<string, DependencyNode>): ValidationResult {
  const errors: string[] = [];
  const warnings: string[] = [];
  const legacyImports = new Map<string, number>();

  for (const [file, node] of graph.entries()) {
    for (const specifier of node.unverifiable) {
      errors.push(
        `❌ Unverifiable import: ${file}\n` +
        `   Dynamic/require specifier is not a string literal, or the target escapes src/;\n` +
        `   the dependency cannot be checked, so it cannot pass.\n` +
        `   Import: ${specifier}`
      );
    }

    if (node.directSupabase && !file.startsWith('integrations/supabase/')) {
      errors.push(
        `❌ Direct Supabase import: ${file}\n` +
        `   Use @/integrations/supabase or @/core/* services instead\n` +
        `   Import: @supabase/supabase-js`
      );
    }

    for (const importPath of node.imports) {
      const forbiddenImport = FORBIDDEN_IMPORT_PATHS.find((rule) =>
        rule.pattern.test(importPath) &&
        !(rule.ownerPrefix && file.startsWith(rule.ownerPrefix))
      );
      if (forbiddenImport) {
        errors.push(
          `❌ Forbidden Supabase import: ${file}\n` +
          `   ${forbiddenImport.message}\n` +
          `   Import: @/${importPath}`
        );
        continue;
      }

      const rawImportLayer = importPath.split('/')[0];
      // Root composition files and dev previews are app layer.
      const importLayer = !importPath.includes('/') || rawImportLayer === 'dev'
        ? 'app'
        : normalizeImportLayer(rawImportLayer);

      // Legacy top-levels are errors, not a migration TODO that still
      // reports PASSED: there is no legacy tree left to migrate.
      if (LEGACY_TOP_LEVELS.has(rawImportLayer)) {
        legacyImports.set(rawImportLayer, (legacyImports.get(rawImportLayer) || 0) + 1);
        errors.push(
          `❌ Legacy import path: ${file}\n` +
          `   @/${rawImportLayer} is a removed legacy top-level; use the canonical layer instead\n` +
          `   Import: @/${importPath}`
        );
        continue;
      }

      // Check for cross-module imports (modules importing from other modules)
      if (node.layer === 'modules' && rawImportLayer === 'modules') {
        const sourceModule = node.module;
        const targetModule = importPath.split('/')[1] ?? null;

        if (sourceModule && targetModule && sourceModule !== targetModule) {
          errors.push(
            `❌ Cross-module import: ${file}\n` +
            `   Module "${sourceModule}" cannot import from module "${targetModule}"\n` +
            `   Import: @/${importPath}\n` +
            `   Solution: Move shared logic to @/core or use events`
          );
        }
        continue; // Skip further validation for same-layer module imports
      }

      // Check if this is an allowed dependency
      const allowedLayers = ALLOWED_DEPENDENCIES[node.layer] || [];

      if (isAllowedImportPathException(node.layer, importLayer, importPath)) {
        continue;
      }

      if (isSupabaseEntrypointAllowedForFile(node.layer, file, importPath)) {
        continue;
      }

      if (!allowedLayers.includes(importLayer)) {
        errors.push(
          `❌ Invalid dependency: ${file}\n` +
          `   Layer "${node.layer}" cannot import from "${importLayer}"\n` +
          `   Import: @/${importPath}\n` +
          `   Allowed: ${allowedLayers.join(', ') || 'none'}`
        );
      }
    }
  }

  return {
    valid: errors.length === 0,
    errors,
    warnings,
    graph,
    legacyImports
  };
}

function generateReport(result: ValidationResult, cycles: string[][]): void {
  console.log('\n=== Dependency Graph Validation Report ===\n');
  
  // Count nodes by layer
  const layerCounts = new Map<string, number>();
  for (const node of result.graph.values()) {
    layerCounts.set(node.layer, (layerCounts.get(node.layer) || 0) + 1);
  }
  
  console.log('📊 Files by Layer:');
  for (const [layer, count] of layerCounts.entries()) {
    console.log(`   ${layer}: ${count} files`);
  }
  console.log();
  
  // Legacy imports
  if (result.legacyImports && result.legacyImports.size > 0) {
    console.log('⚠️  Legacy Import Paths (Migration TODO):');
    for (const [path, count] of result.legacyImports.entries()) {
      console.log(`   @/${path}: ${count} imports`);
    }
    console.log();
  }
  
  // Check for circular dependencies
  console.log('🔄 Checking for circular dependencies...');
  if (cycles.length > 0) {
    console.log(`   ⚠️  Found ${cycles.length} potential circular dependencies`);
    console.log('   (Note: Some may be false positives due to import resolution)');
    if (cycles.length <= 5) {
      for (const cycle of cycles) {
        console.log(`   ${cycle.join(' → ')}`);
      }
    }
  } else {
    console.log('   ✅ No circular dependencies detected');
  }
  console.log();
  
  // Validation results
  console.log('🔍 Dependency Rule Validation:');
  if (result.errors.length === 0) {
    console.log('   ✅ All dependency rules are satisfied');
  } else {
    console.log(`   ❌ Found ${result.errors.length} violations:\n`);
    // Show ALL violations for complete analysis
    for (const error of result.errors) {
      console.log(error);
      console.log();
    }
  }
  
  if (result.warnings.length > 0) {
    console.log('\n⚠️  Warnings:');
    for (const warning of result.warnings) {
      console.log(`   ${warning}`);
    }
  }
  
  console.log('\n=== Summary ===');
  console.log(`Total files analyzed: ${result.graph.size}`);
  console.log(`Circular dependencies: ${cycles.length}`);
  console.log(`Architecture violations: ${result.errors.length}`);
  console.log(`Legacy imports: ${result.legacyImports ? Array.from(result.legacyImports.values()).reduce((a, b) => a + b, 0) : 0}`);
  console.log(`Warnings: ${result.warnings.length}`);
  
  const hasLegacy = result.legacyImports && result.legacyImports.size > 0;
  if (result.valid && cycles.length === 0) {
    console.log(`Status: ✅ PASSED ${hasLegacy ? '(with legacy imports to migrate)' : ''}`);
  } else {
    console.log(`Status: ❌ FAILED`);
  }
  console.log();
}

// Main execution
function main(): void {
  const srcDir = join(process.cwd(), 'src');
  console.log('Building dependency graph...');
  const graph = buildDependencyGraph(srcDir);
  console.log(`Analyzed ${graph.size} files`);

  const result = validateDependencyRules(graph);
  const cycles = detectCircularDependencies(graph);
  generateReport(result, cycles);

  if (!result.valid || cycles.length > 0) {
    process.exit(1);
  }
}

const isMain =
  import.meta.url === `file://${process.argv[1]}` ||
  process.argv[1]?.endsWith('validate-dependencies.ts') ||
  process.argv[1]?.endsWith('validate-dependencies.js');

if (isMain) {
  try {
    main();
  } catch (error) {
    console.error(`❌ Dependency validation failed to run: ${error instanceof Error ? error.message : error}`);
    process.exit(1);
  }
}

export {
  buildDependencyGraph,
  detectCircularDependencies,
  extractSpecifiers,
  getLayer,
  normalizeSpecifierTarget,
  validateDependencyRules,
};
