#!/usr/bin/env node
/**
 * Seleção de testes por impacto (PR/local), sem workflow.
 *
 * Objetivo: rodar primeiro o subconjunto de testes que um diff realmente
 * toca, em vez da suíte inteira (1.4k+ arquivos, serial). NÃO substitui os
 * checks canônicos do PR (Heavy, SSOT Enforcement, All Tests, Canonical,
 * security-scan): é triagem rápida e fail-closed.
 *
 * Como seleciona, nesta ordem:
 *  1. Arquivos globais (package/lock, configs de teste/build/ts, setup,
 *     workflows) -> suíte completa. Qualquer dúvida escala, nunca reduz.
 *  2. Migrações Supabase -> tests/security + tests/architecture (os guards
 *     que leem o histórico de migrações moram lá).
 *  3. Arquivo de teste alterado -> ele mesmo.
 *  4. Código alterado -> testes que o importam direta ou transitivamente
 *     (grafo reverso de imports até 8 saltos, incluindo vi.mock, import
 *     dinâmico, side-effect e barrels; truncamento no teto avisa e escala),
 *     testes que citam o caminho do arquivo como texto (guards de
 *     arquitetura leem fonte via fs) e testes co-localizados (mesmo
 *     diretório/__tests__ com o mesmo nome-base). O grafo cobre src, tools,
 *     api e supabase/functions (Edge/_shared inclusive); tools/ e
 *     supabase/functions/ somam sempre tests/scripts + tests/security.
 *  5. Sem nenhum teste relacionado em src/ -> testes do módulo dono
 *     (src/core/<m>, src/modules/<m>, src/app/<m>); se nem isso existir,
 *     escala para suíte completa com aviso.
 *  6. Docs (.md) -> testes que citam o caminho; sem citação, nenhum teste
 *     e sugere validate:docs-live-links.
 *  7. Caminho fora das regras conhecidas -> suíte completa (fail-closed);
 *     nunca fecha em "nenhum teste" por desconhecimento.
 *  Rename/copy conta origem E destino como alterados (diff --name-status
 *  -z e porcelain -z): só o destino esconderia o arquivo que sumiu.
 *
 * Uso:
 *   node tools/ci/select-impacted-tests.mjs --base origin/main
 *   node tools/ci/select-impacted-tests.mjs --files src/core/auth/AuthService.ts
 *   node tools/ci/select-impacted-tests.mjs --base origin/main --run
 *   node tools/ci/select-impacted-tests.mjs --base origin/main --json
 */
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { dirname, extname, join, relative, resolve } from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const TEST_FILE_RE = /\.(?:test|spec)\.(?:ts|tsx|js|jsx|mjs|cjs)$/;
const SOURCE_EXTS = [".ts", ".tsx", ".js", ".jsx", ".mjs", ".cjs", ".json", ".css"];

export const FULL_SUITE_PATTERNS = [
  /^package(-lock)?\.json$/,
  /^vitest\.config\./,
  /^vite\.config\./,
  /^playwright\.config\./,
  /^tsconfig(\..+)?\.json$/,
  /^eslint\.config\./,
  /^tests\/setup\./,
  /^\.github\/workflows\//,
  /^src\/main\./,
  /^index\.html$/,
  /^vercel\.json$/,
  /^supabase\/config\.toml$/,
  /^\.env(\..+)?$/,
  /^(tailwind|postcss)\.config\./,
];

const MIGRATION_PATTERN = /^supabase\/migrations\//;
const DOC_PATTERN = /\.md$/;

export function normalize(path) {
  return path.replace(/\\/g, "/").replace(/^\.\//, "");
}

export function isTestFile(path) {
  return TEST_FILE_RE.test(path);
}

export function isE2eFile(path) {
  return path.startsWith("tests/e2e/");
}

/** Chave sem extensão para casar import -> arquivo. */
export function moduleKey(path) {
  const ext = extname(path);
  const noExt = SOURCE_EXTS.includes(ext) ? path.slice(0, -ext.length) : path;
  return noExt.replace(/\/index$/, "");
}

function walk(dir, out) {
  const abs = join(ROOT, dir);
  if (!existsSync(abs)) return out;
  for (const entry of readdirSync(abs, { withFileTypes: true })) {
    if (entry.name === "node_modules" || entry.name === "dist") continue;
    const rel = `${dir}/${entry.name}`;
    if (entry.isDirectory()) walk(rel, out);
    else if (TEST_FILE_RE.test(entry.name)) out.push(rel);
  }
  return out;
}

export function collectTestFiles() {
  return [...walk("src", []), ...walk("tests", []), ...walk("tools", []), ...walk("api", [])].sort();
}

function walkSources(dir, out) {
  const abs = join(ROOT, dir);
  if (!existsSync(abs)) return out;
  for (const entry of readdirSync(abs, { withFileTypes: true })) {
    if (entry.name === "node_modules" || entry.name === "dist") continue;
    const rel = `${dir}/${entry.name}`;
    if (entry.isDirectory()) walkSources(rel, out);
    else if (/\.(?:ts|tsx|js|jsx|mjs|cjs)$/.test(entry.name)) out.push(rel);
  }
  return out;
}

export function collectSourceFiles() {
  return [
    ...walkSources("src", []),
    ...walkSources("tools", []),
    ...walkSources("api", []),
    ...walkSources("supabase/functions", []),
  ].sort();
}

const SPECIFIER_RE =
  /(?:from\s+|import\s*\(\s*|import\s+|require\s*\(\s*|vi\.mock\s*\(\s*|jest\.mock\s*\(\s*)["'`]([^"'`]+)["'`]/g;

export function extractSpecifiers(content) {
  const found = [];
  for (const match of content.matchAll(SPECIFIER_RE)) found.push(match[1]);
  return found;
}

/** Resolve um specifier para caminho do repo (sem extensão), ou null se externo. */
export function resolveSpecifier(specifier, fromFile) {
  if (specifier.startsWith("@/")) return moduleKey(`src/${specifier.slice(2)}`);
  if (specifier.startsWith(".")) {
    const base = dirname(fromFile);
    const joined = normalize(join(base, specifier));
    return moduleKey(joined);
  }
  return null;
}

/**
 * Índice reverso: chave de módulo -> arquivos (produção ou teste) que importam;
 * e conteúdo de cada teste para busca de citação textual de caminho.
 */
export function buildIndex(
  testFiles,
  sourceFiles = [],
  read = (f) => readFileSync(join(ROOT, f), "utf8"),
) {
  const importers = new Map();
  const contents = new Map();
  const testSet = new Set(testFiles);
  for (const file of [...sourceFiles, ...testFiles]) {
    let content;
    try {
      content = read(file);
    } catch {
      continue;
    }
    if (testSet.has(file)) contents.set(file, content);
    for (const specifier of extractSpecifiers(content)) {
      const key = resolveSpecifier(specifier, file);
      if (!key) continue;
      if (!importers.has(key)) importers.set(key, new Set());
      importers.get(key).add(file);
    }
  }
  return { importers, contents };
}

/**
 * Testes que alcançam o arquivo alterado pelo grafo reverso de imports,
 * até `maxDepth` saltos (teste -> página -> componente -> util).
 * Retorna { tests, truncated }: truncated=true quando o teto cortou a
 * fronteira com importadores ainda não visitados.
 */
export function transitiveTestImporters(changed, index, testSet, maxDepth = 8) {
  const found = new Set();
  const visited = new Set([moduleKey(changed)]);
  let frontier = [moduleKey(changed)];
  for (let depth = 0; depth < maxDepth && frontier.length > 0; depth += 1) {
    const next = [];
    for (const key of frontier) {
      for (const importer of index.importers.get(key) ?? []) {
        if (testSet.has(importer)) {
          found.add(importer);
          continue;
        }
        const importerKey = moduleKey(importer);
        if (!visited.has(importerKey)) {
          visited.add(importerKey);
          next.push(importerKey);
        }
      }
    }
    frontier = next;
  }
  // Truncamento: fronteira no teto ainda tem importadores não visitados —
  // teste além do teto sumiria em silêncio; quem chama avisa e escala.
  const truncated = frontier.some((key) =>
    [...(index.importers.get(key) ?? [])].some(
      (importer) => !testSet.has(importer) && !visited.has(moduleKey(importer)),
    ),
  );
  return { tests: found, truncated };
}

function colocatedTests(changed, testSet) {
  const dir = normalize(dirname(changed)); // dirname do Windows devolve \
  const base = changed.slice(dir.length + 1).replace(/\.[^.]+$/, "");
  const candidates = [];
  for (const suffix of [".spec.ts", ".spec.tsx", ".test.ts", ".test.tsx", ".spec.js", ".test.js"]) {
    candidates.push(`${dir}/${base}${suffix}`, `${dir}/__tests__/${base}${suffix}`);
  }
  return candidates.filter((c) => testSet.has(c));
}

function moduleOwnerTests(changed, testFiles) {
  const match = changed.match(/^src\/(core|modules|app)\/([^/]+)\//);
  if (!match) return [];
  const prefix = `src/${match[1]}/${match[2]}/`;
  return testFiles.filter((t) => t.startsWith(prefix));
}

function citingTests(changed, contents) {
  const variants = [changed, changed.replace(/^src\//, "")];
  // Asset público é citado por basename/slug, não pelo caminho inteiro;
  // basename de código (index.ts) seria falso positivo, asset é distintivo.
  if (/\.(?:png|jpe?g|webp|svg|ico|avif|gif|mp4|woff2?)$/.test(changed)) {
    variants.push(changed.split("/").pop());
  }
  const found = [];
  for (const [testFile, content] of contents) {
    if (variants.some((v) => content.includes(v))) found.push(testFile);
  }
  return found;
}

/**
 * Classifica o diff. Retorna { mode, vitest, e2e, reasons, warnings, notes }
 * mode: "full" | "targeted" | "none".
 */
export function selectImpacted(changedFiles, testFiles, index) {
  const testSet = new Set(testFiles);
  const selected = new Map(); // arquivo -> motivos[]
  const warnings = [];
  const notes = [];
  let full = false;

  const add = (file, reason) => {
    if (!selected.has(file)) selected.set(file, []);
    if (!selected.get(file).includes(reason)) selected.get(file).push(reason);
  };

  for (const raw of changedFiles) {
    const changed = normalize(raw);
    if (!changed) continue;

    if (FULL_SUITE_PATTERNS.some((re) => re.test(changed))) {
      full = true;
      warnings.push(`${changed}: arquivo global, suíte completa (fail-closed).`);
      continue;
    }
    if (MIGRATION_PATTERN.test(changed)) {
      for (const t of testFiles) {
        if (t.startsWith("tests/security/") || t.startsWith("tests/architecture/")) {
          add(t, `migração alterada: ${changed}`);
        }
      }
      continue;
    }
    if (DOC_PATTERN.test(changed)) {
      // Guard de docs lê .md por caminho: citação seleciona, como código.
      for (const t of citingTests(changed, index.contents)) {
        add(t, `cita o doc alterado: ${changed}`);
      }
      notes.push(`${changed}: doc; rode também npm run validate:docs-live-links.`);
      continue;
    }
    if (isTestFile(changed)) {
      if (testSet.has(changed)) add(changed, "teste alterado");
      else warnings.push(`${changed}: teste novo/fora do índice, incluído mesmo assim.`);
      if (!testSet.has(changed)) add(changed, "teste alterado (novo)");
      continue;
    }

    const related = new Set();
    let truncated = false;
    const collectTransitive = (target) => {
      const result = transitiveTestImporters(target, index, testSet);
      for (const t of result.tests) related.add(t);
      truncated = truncated || result.truncated;
    };
    collectTransitive(changed);
    for (const t of citingTests(changed, index.contents)) related.add(t);
    for (const t of colocatedTests(changed, testSet)) related.add(t);
    // CSS/asset: teste do componente irmão com o mesmo nome-base.
    if (/\.(css|scss)$/.test(changed)) {
      for (const ext of [".tsx", ".ts"]) {
        const sibling = changed.replace(/\.(css|scss)$/, ext);
        collectTransitive(sibling);
        for (const t of colocatedTests(sibling, testSet)) related.add(t);
      }
    }
    if (truncated) {
      full = true;
      warnings.push(
        `${changed}: grafo reverso truncado no teto de saltos com importadores por visitar; suíte completa (fail-closed).`,
      );
    }

    // Edge/tools: citação direta não basta — _shared é importado por ~70
    // funções e guard pode citar uma só. Balde sempre soma aos relacionados.
    if (changed.startsWith("tools/") || changed.startsWith("supabase/functions/")) {
      const bucket = testFiles.filter(
        (t) => t.startsWith("tests/scripts/") || t.startsWith("tests/security/"),
      );
      warnings.push(
        `${changed}: somando tests/scripts + tests/security (superfície compartilhada).`,
      );
      for (const t of related) add(t, `impactado por ${changed}`);
      for (const t of bucket) add(t, `balde compartilhado de ${changed}`);
      continue;
    }

    if (related.size > 0) {
      for (const t of related) add(t, `impactado por ${changed}`);
      continue;
    }

    if (changed.startsWith("src/")) {
      const owner = moduleOwnerTests(changed, testFiles);
      if (owner.length > 0) {
        warnings.push(`${changed}: nenhum teste importa/cita; usando testes do módulo dono.`);
        for (const t of owner) add(t, `módulo dono de ${changed}`);
      } else {
        full = true;
        warnings.push(`${changed}: sem teste relacionado nem módulo dono; suíte completa.`);
      }
      continue;
    }
    full = true;
    warnings.push(
      `${changed}: fora das regras conhecidas e sem teste que importe/cite; suíte completa (fail-closed).`,
    );
  }

  const all = [...selected.keys()].sort();
  const vitest = all.filter((t) => !isE2eFile(t));
  const e2e = all.filter((t) => isE2eFile(t));

  const vitestTotal = testFiles.filter((t) => !isE2eFile(t)).length;
  if (!full && vitest.length > vitestTotal * 0.6) {
    full = true;
    warnings.push(`Seleção cobre ${vitest.length}/${vitestTotal} testes vitest (>60%): rode a suíte completa.`);
  }
  if (e2e.length > 0) {
    notes.push(
      `${e2e.length} spec(s) e2e selecionado(s) não são executados por esta ferramenta (--run roda só vitest); rode o Playwright à parte.`,
    );
  }

  return {
    mode: full ? "full" : all.length > 0 ? "targeted" : "none",
    vitest: full ? [] : vitest,
    e2e: full ? [] : e2e,
    reasons: Object.fromEntries([...selected.entries()].sort()),
    warnings,
    notes,
    totalTestFiles: testFiles.length,
  };
}

function changedFromGit(base) {
  // --name-status -z (não --name-only): rename/copy lista origem E destino.
  // Com --name-only só o destino aparece — mover src/x.ts para docs/x.md
  // parecia "só doc mudou" e a seleção fechava em nenhum teste.
  const diff = spawnSync(
    "git",
    ["diff", "--name-status", "-z", "--find-renames", "--find-copies", `${base}...HEAD`],
    { cwd: ROOT, encoding: "utf8" },
  );
  if (diff.status !== 0) {
    throw new Error(`git diff ${base}...HEAD falhou: ${diff.stderr?.trim()}`);
  }
  const working = spawnSync("git", ["status", "--porcelain", "-z"], {
    cwd: ROOT,
    encoding: "utf8",
  });
  if (working.status !== 0) {
    throw new Error(`git status falhou: ${working.stderr?.trim()}`);
  }
  const dirty = parsePorcelainZ(working.stdout ?? "");
  return [...new Set([...parseNameStatusZ(diff.stdout ?? ""), ...dirty])];
}

/**
 * `git diff --name-status -z`: campos NUL-separados `STATUS\0caminho\0`;
 * rename/copy (`R100`/`C75`) traz `STATUS\0origem\0destino\0`. Origem e
 * destino contam como alterados: a origem sumiu do lugar (quem importava/
 * citava quebra) e o destino nasceu. Saída malformada lança (fail-closed):
 * adivinhar caminho aqui subseleciona teste em silêncio.
 */
export function parseNameStatusZ(stdout) {
  const fields = stdout.split("\0").filter(Boolean);
  const paths = [];
  for (let i = 0; i < fields.length; i += 1) {
    const status = fields[i];
    if (!/^[A-Z][0-9]*$/.test(status)) {
      throw new Error(`git diff --name-status malformado: status "${status}".`);
    }
    const first = fields[i + 1];
    if (!first) throw new Error(`git diff --name-status malformado: ${status} sem caminho.`);
    paths.push(first);
    i += 1;
    if (status.startsWith("R") || status.startsWith("C")) {
      const second = fields[i + 1];
      if (!second) {
        throw new Error(`git diff --name-status malformado: ${status} sem destino.`);
      }
      paths.push(second);
      i += 1;
    }
  }
  return paths;
}

/**
 * `git status --porcelain -z`: caminho cru (espaço ok); rename/copy traz a
 * origem no campo seguinte. Origem E destino contam como alterados (idem
 * parseNameStatusZ) — descartar a origem escondia o arquivo que sumiu.
 */
export function parsePorcelainZ(stdout) {
  const fields = stdout.split("\0").filter(Boolean);
  const paths = [];
  for (let i = 0; i < fields.length; i += 1) {
    const status = fields[i].slice(0, 2);
    const path = fields[i].slice(3);
    if (!path) throw new Error(`git status --porcelain malformado: "${fields[i]}".`);
    paths.push(path);
    if (status.includes("R") || status.includes("C")) {
      const origin = fields[i + 1];
      if (!origin) {
        throw new Error(`git status --porcelain malformado: rename/copy sem origem.`);
      }
      paths.push(origin);
      i += 1;
    }
  }
  return paths;
}

export function parseArgs(argv) {
  const args = { base: null, files: [], json: false, run: false };
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === "--base" || arg === "--files") {
      const value = argv[++i];
      if (!value || value.startsWith("--")) throw new Error(`${arg} exige um valor.`);
      if (arg === "--base") args.base = value;
      else args.files.push(...value.split(",").filter(Boolean));
    } else if (arg === "--json") args.json = true;
    else if (arg === "--run") args.run = true;
    else if (arg === "--help" || arg === "-h") args.help = true;
    else if (arg.startsWith("-")) throw new Error(`Flag desconhecida: ${arg}`);
    else args.files.push(arg);
  }
  return args;
}

function main() {
  let args;
  try {
    args = parseArgs(process.argv.slice(2));
  } catch (error) {
    console.error(error.message);
    console.error("Uso: select-impacted-tests.mjs --base <ref> [--run|--json] | --files a.ts,b.ts");
    process.exit(2);
  }
  if (args.help || (!args.base && args.files.length === 0)) {
    console.log("Uso: select-impacted-tests.mjs --base <ref> [--run|--json] | --files a.ts,b.ts");
    process.exit(args.help ? 0 : 2);
  }
  const changed = args.files.length > 0 ? args.files : changedFromGit(args.base);
  const testFiles = collectTestFiles();
  const result = selectImpacted(changed, testFiles, buildIndex(testFiles, collectSourceFiles()));

  if (args.json) {
    console.log(JSON.stringify({ changed, ...result }, null, 2));
  } else {
    console.log(`Arquivos alterados: ${changed.length}`);
    for (const w of result.warnings) console.log(`  AVISO: ${w}`);
    for (const n of result.notes) console.log(`  NOTA: ${n}`);
    if (result.mode === "full") {
      console.log(`Modo: SUÍTE COMPLETA (${result.totalTestFiles} arquivos de teste) — npm run test`);
    } else if (result.mode === "none") {
      console.log("Modo: nenhum teste impactado pela seleção.");
    } else {
      console.log(
        `Modo: direcionado — ${result.vitest.length} vitest + ${result.e2e.length} e2e de ${result.totalTestFiles} arquivos.`,
      );
      for (const t of [...result.vitest, ...result.e2e]) {
        console.log(`  ${t}  (${result.reasons[t].join("; ")})`);
      }
    }
    console.log("Lembrete: seleção por impacto é triagem; não substitui os checks canônicos do PR.");
  }

  if (args.run) {
    if (result.mode === "none") return;
    const cmd =
      result.mode === "full"
        ? ["vitest", "--run"]
        : ["vitest", "--run", ...result.vitest];
    if (result.mode !== "full" && result.vitest.length === 0) return;
    if (result.mode === "full") {
      console.log("(--run full executa `npx vitest --run`, não `npm run test`.)");
    }
    const run = spawnSync("npx", cmd, { cwd: ROOT, stdio: "inherit" });
    process.exit(run.status ?? 1);
  }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main();
}
