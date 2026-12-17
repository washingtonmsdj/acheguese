import { existsSync, readdirSync, readFileSync } from "node:fs";
import { dirname, join, relative, resolve } from "node:path";
import { describe, expect, it } from "vitest";

/**
 * Guard-de-guards: todo arquivo em tests/architecture + tests/security +
 * src precisa ser selecionado por algum gate de PR, ou ter entrada nomeada
 * numa allowlist ratchet (guard-selection-allowlist.json para tests/,
 * guard-selection-src-allowlist.json para src/, com tetos por subárea),
 * que só encolhe. Spec novo em src/ nasce selecionado ou nomeado.
 *
 * Seleção é reconstruída das fontes reais: workflows com trigger
 * pull_request e reusables por eles chamados via uses: (blocos run, excluindo job/step com
 * if: github.event_name != 'pull_request'), scripts do package.json por
 * eles invocados (recursivo) e os runners MVP. Path trigger NÃO conta
 * como seleção. Comando de teste que o parser não sabe ler reprova
 * (fail-closed): fonte nova entra no parser no mesmo PR que a cria.
 *
 * Comando é segmentado por &&, ||, ;, newline e pipe (ciente de aspas e
 * de continuação de linha \ / `): só seleciona o segmento em que vitest
 * (ou npm run / node runner) é o comando. Echo, comentário, grep e
 * segmento vizinho de eslint citando vitest/path não selecionam nada, e
 * segmento de teste neutralizado por || true (ou || echo / exit 0)
 * reprova nomeado em vez de contar como gate.
 *
 * Glob casa o padrão inteiro (não prefixo): `tests/ssot-*.test.ts` não
 * seleciona `tests/ssot-foo/bar.test.ts`. Flag que filtra ou exclui não
 * empresta seleção: --exclude subtrai do segmento, e --shard/--changed/
 * --related/-t/--testNamePattern/--project/--root (seleção que o parser
 * não reconstrói) reprova nomeado. Valor de flag nunca é alvo. Watch
 * (sem --run/run) não é gate. O universo inclui toda extensão que o
 * vitest coleta (ts/tsx/js/jsx/mjs/cjs/mts/cts): .test.mjs não nasce
 * invisível.
 *
 * `npm run x` expande prex/postx (lifecycle do npm) junto do script.
 * Condição `if:` de job/step é avaliada para pull_request (três valores:
 * roda / não roda / não dá para provar): `== 'push'`, `!= 'pull_request'`
 * (aspas simples ou duplas, com ou sem ${{ }}) e failure() excluem;
 * condição não provada (label, matrix, steps.*, inputs.*) sobre step de
 * teste reprova nomeada em vez de contar como gate. A leitura de
 * jobs/steps é por indentação relativa, não fixa.
 *
 * Runner é lido por tokens (comentário não conta, colchete em string não
 * distorce): array de seleção morto (nome nunca referenciado) ou
 * condicional não conta; em PHASE1_COMMANDS só a tupla cujo comando é
 * vitest seleciona (label/argumento de outra ferramenta não vira
 * diretório); `--run` só conta em array de chamada com contexto vitest,
 * não em comentário nem variável morta.
 */

const ROOT = process.cwd();
const AREAS = ["tests/architecture", "tests/security", "src"] as const;
// Tetos da allowlist de src/ por subárea: teto único esconderia troca
// entre áreas (mobilidade encolhe, shared cresce, verde).
const SRC_SUBAREAS = [
  "src/modules/mobility",
  "src/modules/business",
  "src/core",
  "src/shared",
  "src/app",
  "src/resto",
] as const;

function srcSubarea(path: string): string {
  for (const sub of SRC_SUBAREAS.slice(0, -1)) {
    if (path.startsWith(`${sub}/`)) return sub;
  }
  return "src/resto";
}
const REASONS = new Set([
  "modulo-pausado",
  "diagnostics-only",
  "manual",
  "aguarda-tema",
  // Spec que exige Supabase/credencial real e pula sem env: selecionar
  // seria verde vazio (caso PricingService.runtime).
  "runtime-env",
]);
// Toda extensão que o include padrão do vitest coleta. Só ts/tsx no walk
// deixava .test.mjs fora do universo e de qualquer contagem (2 arquivos
// em tests/architecture nasceram invisíveis assim).
const TEST_EXT = "(?:tsx|ts|jsx|js|mjs|cjs|mts|cts)";
// tsx antes de ts + fronteira: sem isso `.spec.tsx` casa truncado como
// `.spec.ts`, fora do universo, e a seleção explícita some em silêncio.
const TEST_PATH_RE = new RegExp(
  `(?:tests|src|tools|api)\\/[A-Za-z0-9_./-]+\\.(?:test|spec)\\.${TEST_EXT}(?![A-Za-z])`,
  "g",
);
const TEST_FILE_RE = new RegExp(`\\.(?:test|spec)\\.${TEST_EXT}$`);

function walk(dir: string): string[] {
  const out: string[] = [];
  for (const entry of readdirSync(resolve(ROOT, dir), {
    withFileTypes: true,
  })) {
    const rel = `${dir}/${entry.name}`;
    if (entry.isDirectory()) out.push(...walk(rel));
    else if (TEST_FILE_RE.test(entry.name)) out.push(rel);
  }
  return out;
}

const universe = AREAS.flatMap((area) => walk(area)).sort();
const universeSet = new Set(universe);
// Todo arquivo de teste no disco (tests/ inteiro + src/ + tools/ + api/):
// alvo fora do universo (tests/regression, tests/ssot-*.test.ts na raiz,
// tools/ci/__tests__/*.spec.mjs) é alvo legível sem selecionar nada — e
// glob/filtro que não casa nem no disco com --passWithNoTests é verde
// vazio, não gate. Sem tools/api aqui, selecionar o spec da ferramenta
// de impacto invalidava o segmento inteiro como "filtro sem match".
const diskTestFiles = [
  ...walk("tests"),
  ...walk("src"),
  ...walk("tools"),
  ...walk("api"),
].sort();

// Glob de verdade, ancorado no path inteiro: * não cruza /, ** cruza,
// **/ também casa zero diretórios, ? é um caractere sem /, {a,b} alterna
// e [..] é classe. Prefixo puro selecionava arquivo que o glob não casa
// (tests/ssot-*.test.ts marcaria tests/ssot-foo/bar.test.ts).
function globToRegExp(glob: string): RegExp {
  let re = "^";
  for (let i = 0; i < glob.length; i++) {
    const c = glob[i];
    if (c === "*") {
      if (glob[i + 1] === "*") {
        if (glob[i + 2] === "/") {
          re += "(?:.*/)?";
          i += 2;
        } else {
          re += ".*";
          i += 1;
        }
      } else {
        re += "[^/]*";
      }
    } else if (c === "?") {
      re += "[^/]";
    } else if (c === "{") {
      const end = glob.indexOf("}", i);
      if (end < 0) {
        re += "\\{";
      } else {
        const alts = glob
          .slice(i + 1, end)
          .split(",")
          .map((alt) => globToRegExp(alt).source.slice(1, -1));
        re += `(?:${alts.join("|")})`;
        i = end;
      }
    } else if (c === "[") {
      const end = glob.indexOf("]", i);
      if (end < 0) {
        re += "\\[";
      } else {
        const inner = glob.slice(i + 1, end).replace(/^!/, "^");
        re += `[${inner}]`;
        i = end;
      }
    } else {
      re += c.replace(/[.+^$()|\\]/g, "\\$&");
    }
  }
  return new RegExp(`${re}$`);
}

function globMatches(glob: string, files: string[]): string[] {
  const re = globToRegExp(glob);
  return files.filter((f) => re.test(f));
}

interface Selection {
  selected: Set<string>;
  unknown: string[];
}

interface CommandSegment {
  text: string;
  operatorBefore: string;
}

// Segmenta um comando de shell/PowerShell por &&, ||, ;, newline e pipe,
// sem cortar dentro de aspas nem de parênteses ($(...) / condição), e
// juntando continuação de linha (barra invertida do bash, crase do
// PowerShell) antes de cortar. Linha de comentário não é comando.
function commandSegments(command: string): CommandSegment[] {
  const logical: string[] = [];
  for (const rawLine of command.split("\n")) {
    const line = rawLine.trim();
    if (!line || line.startsWith("#")) continue;
    const prev = logical[logical.length - 1];
    if (prev !== undefined && /[\\`]$/.test(prev)) {
      logical[logical.length - 1] = `${prev.slice(0, -1).trimEnd()} ${line}`;
    } else {
      logical.push(line);
    }
  }
  const text = logical.join("\n");
  const segments: CommandSegment[] = [];
  let quote: string | null = null;
  let depth = 0;
  let start = 0;
  let operatorBefore = "";
  const push = (end: number, nextOperator: string) => {
    const segment = text.slice(start, end).trim();
    if (segment) segments.push({ text: segment, operatorBefore });
    operatorBefore = nextOperator;
  };
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quote) {
      if (c === "\\" && quote === '"') i++;
      else if (c === quote) quote = null;
      continue;
    }
    if (c === '"' || c === "'") {
      quote = c;
      continue;
    }
    if (c === "\\") {
      i++;
      continue;
    }
    if (c === "(") depth++;
    else if (c === ")") depth = Math.max(0, depth - 1);
    if (depth > 0) continue;
    if (text.startsWith("&&", i) || text.startsWith("||", i)) {
      push(i, text.slice(i, i + 2));
      i++;
      start = i + 1;
    } else if (c === ";" || c === "\n") {
      push(i, c);
      start = i + 1;
    } else if (c === "|") {
      push(i, "|");
      if (text[i + 1] === "&") i++;
      start = i + 1;
    } else if (c === "&" && text[i - 1] !== ">" && text[i + 1] !== ">") {
      // & solto é background; >& e &> são redirecionamento, não corte.
      push(i, "&");
      start = i + 1;
    }
  }
  push(text.length, "");
  return segments;
}

function segmentTokens(text: string): string[] {
  const tokens: string[] = [];
  for (const m of text.matchAll(/"([^"]*)"|'([^']*)'|(\S+)/g)) {
    tokens.push(m[1] ?? m[2] ?? m[3]);
  }
  return tokens;
}

const SHELL_KEYWORDS = new Set([
  "if",
  "then",
  "else",
  "elif",
  "while",
  "until",
  "do",
  "!",
  "{",
  "}",
  "(",
  "time",
]);

// Comando do segmento: primeira palavra executável, pulando keyword de
// shell, atribuição de ambiente e wrapper conhecido (npx/pnpm/yarn/bunx/
// cross-env). `echo vitest ...` tem comando echo, não vitest.
function segmentCommand(text: string): { word: string; args: string[] } {
  const tokens = segmentTokens(text);
  while (tokens.length && SHELL_KEYWORDS.has(tokens[0])) tokens.shift();
  for (;;) {
    const head = tokens[0] ?? "";
    if (/^[A-Za-z_][A-Za-z0-9_]*=/.test(head)) {
      tokens.shift();
    } else if (head === "env" || head === "cross-env") {
      tokens.shift();
      while (tokens[0]?.startsWith("-")) tokens.shift();
    } else if (head === "npx" || head === "bunx") {
      tokens.shift();
      while (tokens[0]?.startsWith("-")) {
        const flag = tokens.shift()!;
        if (flag === "--package" || flag === "-p") tokens.shift();
      }
    } else if (
      head === "pnpm" &&
      (tokens[1] === "exec" || tokens[1] === "dlx")
    ) {
      tokens.splice(0, 2);
      while (tokens[0]?.startsWith("-")) tokens.shift();
    } else if (head === "yarn") {
      tokens.shift();
      if (tokens[0] === "exec") tokens.shift();
    } else if (head === "bun" && tokens[1] === "x") {
      tokens.splice(0, 2);
    } else {
      break;
    }
  }
  const raw = tokens.shift() ?? "";
  const word = raw
    .split("/")
    .pop()!
    .replace(/\.(?:cmd|exe)$/i, "")
    .toLowerCase();
  return { word, args: tokens };
}

// Comandos que citam vitest/npm sem executar teste: não selecionam e não
// são erro. Qualquer outro comando citando vitest fora de posição de
// comando é forma que o parser não sabe ler: reprova (fail-closed).
const NON_TEST_COMMANDS = new Set([
  "echo",
  "printf",
  "grep",
  "egrep",
  "fgrep",
  "rg",
  "cat",
  "ls",
  "test",
  "[",
  "true",
  "false",
  "exit",
  "tee",
  "head",
  "tail",
  "wc",
  "find",
  "sed",
  "awk",
  "jq",
  "set-content",
  "write-host",
  "write-output",
  "out-null",
  "new-item",
  "remove-item",
]);

// Segmento de teste seguido de || true / || echo / || exit 0 (ou grupo
// || { ... } sem exit não-zero) não é gate: a falha é engolida. Pipe
// para true idem. Pipe para tee conta (pipefail é do bloco, como antes).
function neutralizedByNext(
  segments: CommandSegment[],
  index: number,
): boolean {
  const next = segments[index + 1];
  if (!next) return false;
  const { word, args } = segmentCommand(next.text);
  if (next.operatorBefore === "|") {
    return (word === "true" || word === ":") && args.length === 0;
  }
  if (next.operatorBefore !== "||") return false;
  if (next.text.startsWith("{")) {
    // Grupo || { ... }: só propaga se algum segmento sai não-zero.
    for (let j = index + 1; j < segments.length; j++) {
      const inner = segmentCommand(segments[j].text);
      if (inner.word === "false") return false;
      if (
        inner.word === "exit" &&
        inner.args[0] !== undefined &&
        inner.args[0] !== "0"
      ) {
        return false;
      }
      if (segments[j].text.startsWith("}")) break;
    }
    return true;
  }
  if (word === "true" || word === ":" || word === "echo" || word === "printf") {
    return true;
  }
  if (word === "exit") return args[0] === undefined || args[0] === "0";
  return false;
}

function addPathsFromCommand(
  command: string,
  sel: Selection,
  source: string,
): void {
  const segments = commandSegments(command);
  segments.forEach((segment, index) => {
    const { word, args } = segmentCommand(segment.text);
    if (word !== "vitest") {
      if (/\bvitest\b(?!\.)/.test(segment.text) && !NON_TEST_COMMANDS.has(word)) {
        sel.unknown.push(
          `${source}: vitest fora de posição de comando: ${segment.text}`,
        );
      }
      return;
    }
    if (neutralizedByNext(segments, index)) {
      sel.unknown.push(
        `${source}: vitest neutralizado por || true/echo: ${segment.text}`,
      );
      return;
    }
    // Só o segmento vitest seleciona, e só os alvos posicionais dele:
    // glob de eslint vizinho ('src/**/*.{ts,tsx}') não marca árvore
    // nenhuma, e valor de flag (--exclude <path>, --config <path>) nunca
    // é alvo — extrair path do texto inteiro contava o excluído como
    // selecionado.
    const tokens = args.filter(
      (a) => !/^\d*>&\d+$/.test(a) && !/^\d*>/.test(a),
    );
    if (tokens.some((a) => a.includes("$"))) {
      sel.unknown.push(`${source}: vitest com variável: ${segment.text}`);
      return;
    }
    // Flag que muda a seleção de um jeito que o parser não reconstrói
    // (shard/changed/related/filtro por nome/projeto/root): reprova
    // nomeado em vez de contar o alvo inteiro como gate.
    const FILTER_FLAGS = [
      "--shard",
      "--changed",
      "--related",
      "--testNamePattern",
      "--test-name-pattern",
      "-t",
      "--project",
      "--workspace",
      "--root",
      "--watch",
      "-w",
    ];
    const filterFlag = tokens.find((a) =>
      FILTER_FLAGS.some((f) => a === f || a.startsWith(`${f}=`)),
    );
    if (filterFlag) {
      sel.unknown.push(
        `${source}: vitest com flag de filtro não reconstruível (${filterFlag}): ${segment.text}`,
      );
      return;
    }
    // Flags conhecidas com valor: o valor é consumido, nunca vira alvo.
    // Flag desconhecida em forma de espaço seguida de token com cara de
    // alvo é ambígua (valor ou alvo?): reprova. Forma --flag=valor não
    // empresta alvo e passa.
    const VALUE_FLAGS = new Set([
      "--config",
      "-c",
      "--environment",
      "--pool",
      "--maxWorkers",
      "--max-workers",
      "--minWorkers",
      "--min-workers",
      "--reporter",
      "--outputFile",
      "--output-file",
      "--mode",
      "--retry",
      "--bail",
      "--testTimeout",
      "--test-timeout",
      "--hookTimeout",
      "--hook-timeout",
      "--teardownTimeout",
      "--teardown-timeout",
      "--slowTestThreshold",
      "--sequence-seed",
      "--coverage-reporter",
      "--coverage-reportsDirectory",
      "--typecheck-tsconfig",
    ]);
    const BOOLEAN_FLAGS = new Set([
      "--run",
      "--passWithNoTests",
      "--coverage",
      "--ui",
      "--globals",
      "--isolate",
      "--no-isolate",
      "--fileParallelism",
      "--no-file-parallelism",
      "--allowOnly",
      "--dangerouslyIgnoreUnhandledErrors",
      "--silent",
      "--hideSkippedTests",
      "--update",
      "-u",
      "--typecheck",
      "--typecheck-only",
      "--poolOptions-threads-singleThread",
    ]);
    const segmentSelected = new Set<string>();
    const excludes: string[] = [];
    let hasTarget = false;
    // Pré-varredura: a flag pode vir depois do alvo no comando.
    const passWithNoTests = tokens.includes("--passWithNoTests");
    let runMode = false;
    let sawPositional = false;
    const addDir = (dir: string) => {
      const clean = dir.replace(/\/+$/, "");
      if (
        universe.some((f) => f.startsWith(`${clean}/`)) ||
        diskTestFiles.some((f) => f.startsWith(`${clean}/`)) ||
        existsSync(resolve(ROOT, clean))
      ) {
        hasTarget = true;
        for (const f of universe) {
          if (f.startsWith(`${clean}/`)) segmentSelected.add(f);
        }
      }
    };
    for (let i = 0; i < tokens.length; i++) {
      const token = tokens[i];
      const eq = token.indexOf("=");
      const flagName = token.startsWith("-") && eq > 0 ? token.slice(0, eq) : token;
      const flagValue =
        token.startsWith("-") && eq > 0 ? token.slice(eq + 1) : undefined;
      if (flagName === "--exclude") {
        const value = flagValue ?? tokens[++i];
        if (value === undefined) {
          sel.unknown.push(
            `${source}: vitest --exclude sem valor: ${segment.text}`,
          );
          return;
        }
        excludes.push(value);
        continue;
      }
      if (flagName === "--dir") {
        const value = flagValue ?? tokens[++i];
        if (value === undefined) {
          sel.unknown.push(
            `${source}: vitest --dir sem valor: ${segment.text}`,
          );
          return;
        }
        addDir(value);
        continue;
      }
      if (VALUE_FLAGS.has(flagName)) {
        if (flagValue === undefined) i++;
        continue;
      }
      if (token.startsWith("-")) {
        if (token === "--run") runMode = true;
        if (flagValue !== undefined || BOOLEAN_FLAGS.has(token)) continue;
        const next = tokens[i + 1];
        if (
          next !== undefined &&
          (/^(?:tests|src|tools|api)\//.test(next) || /[*?{]/.test(next))
        ) {
          sel.unknown.push(
            `${source}: vitest com flag desconhecida (${token}) antes de alvo: ${segment.text}`,
          );
          return;
        }
        continue;
      }
      // Posicional.
      if (token === "run" && !sawPositional) {
        runMode = true;
        continue;
      }
      sawPositional = true;
      if (/[*?{]/.test(token)) {
        // Glob casa o padrão inteiro no disco; seleciona a interseção
        // com o universo. Glob que não casa nada no disco só é alvo
        // legível sem --passWithNoTests (o vitest reprova sozinho);
        // com a flag, é verde vazio disfarçado de gate.
        const diskMatches = globMatches(token, diskTestFiles);
        if (diskMatches.length === 0 && passWithNoTests) {
          sel.unknown.push(
            `${source}: vitest --passWithNoTests com glob sem match no disco (${token}): ${segment.text}`,
          );
          return;
        }
        hasTarget = true;
        for (const f of diskMatches) {
          if (universeSet.has(f)) segmentSelected.add(f);
        }
      } else if (
        new RegExp(
          `^(?:tests|src|tools|api)\\/[A-Za-z0-9_./-]+\\.(?:test|spec)\\.${TEST_EXT}$`,
        ).test(token)
      ) {
        if (!existsSync(resolve(ROOT, token)) && passWithNoTests) {
          sel.unknown.push(
            `${source}: vitest --passWithNoTests com alvo inexistente (${token}): ${segment.text}`,
          );
          return;
        }
        hasTarget = true;
        if (universeSet.has(token)) segmentSelected.add(token);
      } else if (/^(?:tests|src|tools|api)\/[A-Za-z0-9_./-]+$/.test(token)) {
        addDir(token);
      } else {
        // Filtro por substring do nome do arquivo (vitest --run BuscaPage):
        // seleciona quem casa no universo; sem match nem no disco, o
        // parser não sabe o que roda — reprova em vez de adivinhar.
        const diskMatches = diskTestFiles.filter((f) => f.includes(token));
        if (diskMatches.length === 0) {
          sel.unknown.push(
            `${source}: vitest com filtro sem match no disco (${token}): ${segment.text}`,
          );
          return;
        }
        hasTarget = true;
        for (const f of diskMatches) {
          if (universeSet.has(f)) segmentSelected.add(f);
        }
      }
    }
    if (!runMode) {
      // Sem --run/run é watch: não termina, não é gate, não seleciona.
      sel.unknown.push(
        `${source}: vitest sem --run (watch não é gate): ${segment.text}`,
      );
      return;
    }
    if (!sawPositional && !hasTarget) {
      // vitest --run pelado: suíte inteira.
      for (const f of universe) segmentSelected.add(f);
      hasTarget = true;
    }
    // --exclude subtrai deste segmento (path exato, diretório ou glob);
    // outro segmento/script ainda pode selecionar o mesmo arquivo.
    for (const pattern of excludes) {
      const re = /[*?{]/.test(pattern) ? globToRegExp(pattern) : null;
      for (const f of [...segmentSelected]) {
        if (
          f === pattern ||
          f.startsWith(`${pattern.replace(/\/+$/, "")}/`) ||
          (re !== null && re.test(f))
        ) {
          segmentSelected.delete(f);
        }
      }
    }
    if (!hasTarget) {
      sel.unknown.push(
        `${source}: vitest sem alvo legível: ${segment.text}`,
      );
      return;
    }
    for (const f of segmentSelected) sel.selected.add(f);
  });
}

// Anti-super-seleção: num runner, só conta path/diretório dentro de array
// nomeado de seleção referenciado ou como argumento --run em chamada com
// contexto vitest. String de exemplo ou comentário citando src/... NÃO
// seleciona árvore nenhuma — em src/ isso seria falso verde em massa.
//
// A leitura é por tokens, não texto: comentário some no lexer, colchete
// dentro de string/regex não distorce o fim do array, e `'--run', '<path>'`
// em comentário ou variável morta não seleciona. Array nomeado que ninguém
// referencia (morto) ou definido condicionalmente não conta — e reprova
// nomeado, porque seleção morta com cara de viva é a armadilha. Em
// PHASE1_COMMANDS só a tupla cujo comando é vitest seleciona: label e
// argumento de outra ferramenta não viram diretório.
const RUNNER_SELECTION_ARRAYS = [
  "ACTIVE_OWNER_ROOTS",
  "EXPLICIT_MVP_CONTRACTS",
  "ARCHITECTURE_GATE_FILES",
  "MVP_REGRESSION_FILES",
  "PHASE1_COMMANDS",
];

interface JsToken {
  kind: "string" | "ident" | "punct" | "number" | "regex" | "template";
  value: string;
}

// Lexer mínimo de JS para runner .mjs: strings viram um token só,
// comentários são descartados e regex não vaza colchete/aspas para a
// contagem de profundidade.
function lexJs(body: string): JsToken[] {
  const tokens: JsToken[] = [];
  const regexAllowed = (): boolean => {
    const prev = tokens[tokens.length - 1];
    if (!prev) return true;
    if (prev.kind === "ident") {
      return [
        "return",
        "typeof",
        "case",
        "in",
        "of",
        "new",
        "delete",
        "void",
        "instanceof",
        "yield",
        "await",
      ].includes(prev.value);
    }
    if (prev.kind === "punct") return !/[)\]}]/.test(prev.value);
    return false;
  };
  for (let i = 0; i < body.length; i++) {
    const c = body[i];
    if (/\s/.test(c)) continue;
    if (c === "/" && body[i + 1] === "/") {
      while (i < body.length && body[i] !== "\n") i++;
      continue;
    }
    if (c === "/" && body[i + 1] === "*") {
      const end = body.indexOf("*/", i + 2);
      i = end < 0 ? body.length : end + 1;
      continue;
    }
    if (c === "'" || c === '"') {
      let value = "";
      for (i++; i < body.length && body[i] !== c; i++) {
        if (body[i] === "\\") value += body[++i] ?? "";
        else value += body[i];
      }
      tokens.push({ kind: "string", value });
      continue;
    }
    if (c === "`") {
      let value = "";
      let interpolated = false;
      for (i++; i < body.length && body[i] !== "`"; i++) {
        if (body[i] === "\\") value += body[++i] ?? "";
        else if (body[i] === "$" && body[i + 1] === "{") {
          interpolated = true;
          let depth = 0;
          for (; i < body.length; i++) {
            if (body[i] === "{") depth++;
            else if (body[i] === "}" && --depth === 0) break;
          }
        } else value += body[i];
      }
      tokens.push({
        kind: interpolated ? "template" : "string",
        value,
      });
      continue;
    }
    if (c === "/" && regexAllowed()) {
      let inClass = false;
      for (i++; i < body.length && body[i] !== "\n"; i++) {
        if (body[i] === "\\") i++;
        else if (body[i] === "[") inClass = true;
        else if (body[i] === "]") inClass = false;
        else if (body[i] === "/" && !inClass) break;
      }
      while (/[a-z]/.test(body[i + 1] ?? "")) i++;
      tokens.push({ kind: "regex", value: "/" });
      continue;
    }
    if (/[A-Za-z_$]/.test(c)) {
      let value = c;
      while (/[A-Za-z0-9_$]/.test(body[i + 1] ?? "")) value += body[++i];
      tokens.push({ kind: "ident", value });
      continue;
    }
    if (/[0-9]/.test(c)) {
      let value = c;
      while (/[A-Za-z0-9_.]/.test(body[i + 1] ?? "")) value += body[++i];
      tokens.push({ kind: "number", value });
      continue;
    }
    const three = body.slice(i, i + 3);
    const two = body.slice(i, i + 2);
    if (["...", "===", "!=="].includes(three)) {
      tokens.push({ kind: "punct", value: three });
      i += 2;
    } else if (
      ["==", "!=", ">=", "<=", "&&", "||", "=>", "?.", "??", "++", "--", "+=", "-="].includes(two)
    ) {
      tokens.push({ kind: "punct", value: two });
      i += 1;
    } else {
      tokens.push({ kind: "punct", value: c });
    }
  }
  return tokens;
}

// Índice do token que fecha o abre em `start` (colchete/chave/parêntese),
// contando só tokens de pontuação — string com "]" não fecha nada.
function matchingToken(tokens: JsToken[], start: number): number {
  const open = tokens[start].value;
  const close = open === "[" ? "]" : open === "{" ? "}" : ")";
  let depth = 0;
  for (let i = start; i < tokens.length; i++) {
    if (tokens[i].kind !== "punct") continue;
    if (tokens[i].value === open) depth++;
    else if (tokens[i].value === close && --depth === 0) return i;
  }
  return -1;
}

// Elementos de primeiro nível de um array (faixas de tokens entre vírgulas
// de profundidade zero).
function arrayElements(
  tokens: JsToken[],
  start: number,
  end: number,
): JsToken[][] {
  const elements: JsToken[][] = [];
  let depth = 0;
  let from = start + 1;
  for (let i = start + 1; i < end; i++) {
    const t = tokens[i];
    if (t.kind !== "punct") continue;
    if (["[", "{", "("].includes(t.value)) depth++;
    else if (["]", "}", ")"].includes(t.value)) depth--;
    else if (t.value === "," && depth === 0) {
      if (from < i) elements.push(tokens.slice(from, i));
      from = i + 1;
    }
  }
  if (from < end) elements.push(tokens.slice(from, end));
  return elements;
}

function extractRunnerSelection(
  body: string,
  onlyNames?: Set<string>,
): {
  paths: string[];
  dirs: string[];
  unknown: string[];
} {
  const tokens = lexJs(body);
  const paths = new Set<string>();
  const dirs = new Set<string>();
  const unknown: string[] = [];
  const identCount = new Map<string, number>();
  for (const t of tokens) {
    if (t.kind === "ident") {
      identCount.set(t.value, (identCount.get(t.value) ?? 0) + 1);
    }
  }
  const collect = (value: string) => {
    if (!/^(?:tests|src|tools|api)\//.test(value)) return false;
    if (TEST_FILE_RE.test(value)) paths.add(value);
    else dirs.add(value);
    return true;
  };
  // Arrays nomeados de seleção.
  for (const name of RUNNER_SELECTION_ARRAYS) {
    if (onlyNames && !onlyNames.has(name)) continue;
    let decl = -1;
    for (let i = 0; i + 2 < tokens.length; i++) {
      if (
        tokens[i].kind === "ident" &&
        ["const", "let", "var"].includes(tokens[i].value) &&
        tokens[i + 1].kind === "ident" &&
        tokens[i + 1].value === name &&
        tokens[i + 2].value === "="
      ) {
        decl = i;
        break;
      }
    }
    if (decl < 0) continue;
    const valueAt = decl + 3;
    if (tokens[valueAt]?.value !== "[") {
      unknown.push(`${name}: definição não-array (condicional?) não reconstruível`);
      continue;
    }
    // `export const` e referencia externa (registry importado pelo runner):
    // nao e array morto. Sem export e sem uso local, segue reprovando.
    const exported = tokens[decl - 1]?.value === "export";
    if (!exported && (identCount.get(name) ?? 0) < 2) {
      unknown.push(`${name}: array de seleção morto (nunca referenciado)`);
      continue;
    }
    const end = matchingToken(tokens, valueAt);
    if (end < 0) {
      unknown.push(`${name}: array sem fechamento legível`);
      continue;
    }
    for (const element of arrayElements(tokens, valueAt, end)) {
      if (name === "PHASE1_COMMANDS") {
        // Tupla [label, comando, args]: só seleciona se o comando é
        // vitest (direto ou via npm exec/npx). Label e argumento de
        // outra ferramenta não viram diretório.
        if (element[0]?.value !== "[") {
          unknown.push(`${name}: tupla não-array não reconstruível`);
          continue;
        }
        const tupleEnd = matchingToken(element, 0);
        const tuple = arrayElements(element, 0, tupleEnd);
        const stringsOf = (el: JsToken[] | undefined): string[] | null =>
          el && el[0]?.value === "["
            ? arrayElements(el, 0, matchingToken(el, 0)).map((arg) =>
                arg.length === 1 && arg[0].kind === "string"
                  ? arg[0].value
                  : "\0dinâmico",
              )
            : null;
        const command =
          tuple[1]?.length === 1 && tuple[1][0].kind === "string"
            ? tuple[1][0].value
            : null;
        const args = stringsOf(tuple[2]);
        if (command === null || args === null) {
          unknown.push(`${name}: tupla dinâmica não reconstruível`);
          continue;
        }
        const vitestAt =
          command === "vitest" ? -1 : args.indexOf("vitest");
        if (command !== "vitest" && vitestAt < 0) continue;
        for (const arg of args.slice(vitestAt + 1)) {
          if (arg === "\0dinâmico") {
            unknown.push(`${name}: argumento dinâmico em tupla vitest`);
          } else if (arg === "run" || arg === "--run" || arg === "--") {
            continue;
          } else if (arg.startsWith("-")) {
            unknown.push(`${name}: flag em tupla vitest não reconstruível (${arg})`);
          } else if (!collect(arg)) {
            unknown.push(`${name}: alvo vitest fora de tests/src (${arg})`);
          }
        }
        continue;
      }
      if (element.length === 1 && element[0].kind === "string") {
        if (!collect(element[0].value)) {
          unknown.push(
            `${name}: elemento que não é path/diretório de teste (${element[0].value})`,
          );
        }
      } else {
        // Spread, identificador, template com interpolação, concatenação:
        // seleção parcial silenciosa não vale — reprova nomeado.
        unknown.push(`${name}: elemento dinâmico não reconstruível`);
      }
    }
  }
  // Argumento direto: array com --run em contexto vitest (elemento
  // vitestCli/"vitest" no próprio array ou em argumento anterior da mesma
  // chamada, ex. spawnSync(vitestCli, ['--run', 'src/core/maps'])).
  for (let i = 0; i < tokens.length; i++) {
    if (tokens[i].value !== "[") continue;
    const end = matchingToken(tokens, i);
    if (end < 0) continue;
    const elements = arrayElements(tokens, i, end);
    const stringAt = (el: JsToken[]) =>
      el.length === 1 && el[0].kind === "string" ? el[0].value : null;
    const runAt = elements.findIndex((el) =>
      ["--run", "run"].includes(stringAt(el) ?? ""),
    );
    if (runAt < 0) continue;
    const hasVitestElement = elements.some(
      (el) =>
        (el.length === 1 && el[0].kind === "ident" && el[0].value === "vitestCli") ||
        stringAt(el) === "vitest",
    );
    // Contexto da chamada: tokens desde o '(' não fechado anterior.
    let callContextVitest = false;
    let depth = 0;
    for (let j = i - 1; j >= 0; j--) {
      const t = tokens[j];
      if (t.kind === "punct" && ["]", "}", ")"].includes(t.value)) depth++;
      else if (t.kind === "punct" && ["[", "{", "("].includes(t.value)) {
        if (depth === 0) {
          callContextVitest = tokens
            .slice(j, i)
            .some(
              (x) =>
                (x.kind === "ident" && x.value === "vitestCli") ||
                (x.kind === "string" && x.value === "vitest"),
            );
          break;
        }
        depth--;
      }
    }
    if (!hasVitestElement && !callContextVitest) continue;
    // Array atribuído a variável nunca referenciada é código morto.
    const prev = tokens[i - 1];
    const prevPrev = tokens[i - 2];
    if (
      prev?.value === "=" &&
      prevPrev?.kind === "ident" &&
      (identCount.get(prevPrev.value) ?? 0) < 2
    ) {
      unknown.push(
        `array --run morto atribuído a ${prevPrev.value} (nunca referenciado)`,
      );
      continue;
    }
    for (const element of elements.slice(runAt + 1)) {
      const value = stringAt(element);
      if (value === null) continue; // spread/ident: array nomeado cobre
      if (value.startsWith("-")) continue;
      collect(value);
    }
  }
  return { paths: [...paths], dirs: [...dirs], unknown };
}

function expandRunner(
  runner: string,
  sel: Selection,
  source: string,
): void {
  if (!existsSync(resolve(ROOT, runner))) {
    sel.unknown.push(`${source}: runner inexistente: ${runner}`);
    return;
  }
  const body = readFileSync(resolve(ROOT, runner), "utf8");
  const tokens = lexJs(body);
  // Detecção por token de código, não por texto: "vitest" em comentário
  // ou label não faz do arquivo um runner, e spawn em comentário também
  // não. Vitest de verdade sem spawn legível reprova em vez de sumir.
  const hasVitest = tokens.some(
    (t) =>
      (t.kind === "ident" && (t.value === "vitestCli" || t.value === "vitest")) ||
      (t.kind === "string" &&
        (t.value === "vitest" || t.value.endsWith("vitest/vitest.mjs"))),
  );
  if (!hasVitest) return;
  const hasSpawn = tokens.some(
    (t) =>
      t.kind === "ident" &&
      ["spawnSync", "execFileSync", "spawn", "execFile", "execSync", "exec"].includes(
        t.value,
      ),
  );
  if (!hasSpawn) {
    sel.unknown.push(`runner ${runner}: vitest sem spawn legível`);
    return;
  }
  const found = extractRunnerSelection(body);
  // Registry de selecao importado: segue import relativo (um nivel) e le
  // SO os arrays nomeados que o runner importa. Import relativo de .mjs
  // inexistente ou array importado sem definicao legivel reprova nomeado
  // (fail-closed): mover a lista para o registry nao pode apagar o gate.
  for (let i = 0; i < tokens.length; i++) {
    if (tokens[i].kind !== "ident" || tokens[i].value !== "import") continue;
    let spec: string | null = null;
    const imported = new Set<string>();
    for (let j = i + 1; j < Math.min(i + 40, tokens.length); j++) {
      if (tokens[j].value === ";") break;
      if (tokens[j].kind === "ident" && RUNNER_SELECTION_ARRAYS.includes(tokens[j].value)) {
        imported.add(tokens[j].value);
      }
      if (tokens[j].kind === "ident" && tokens[j].value === "from") {
        if (tokens[j + 1]?.kind === "string") spec = tokens[j + 1].value;
        break;
      }
      if (tokens[j].kind === "string") { spec = tokens[j].value; break; }
    }
    if (!spec || !spec.startsWith(".")) continue;
    if (imported.size === 0) continue;
    const target = join(dirname(runner), spec).replace(/\\/g, "/");
    if (!existsSync(resolve(ROOT, target))) {
      sel.unknown.push(`runner ${runner}: registry importado inexistente: ${target}`);
      continue;
    }
    const sub = extractRunnerSelection(
      readFileSync(resolve(ROOT, target), "utf8"),
      imported,
    );
    for (const u of sub.unknown) {
      sel.unknown.push(`runner ${runner} -> ${target}: ${u}`);
    }
    if (sub.paths.length === 0 && sub.dirs.length === 0) {
      sel.unknown.push(
        `runner ${runner} -> ${target}: array importado sem selecao legivel (${[...imported].join(", ")})`,
      );
    }
    found.paths.push(...sub.paths);
    found.dirs.push(...sub.dirs);
  }
  for (const u of found.unknown) sel.unknown.push(`runner ${runner}: ${u}`);
  for (const path of found.paths) {
    if (universeSet.has(path)) sel.selected.add(path);
  }
  for (const dir of found.dirs) {
    if (/[*?{]/.test(dir)) {
      // Glob em array de runner casa o padrão inteiro, não prefixo.
      for (const f of globMatches(dir, universe)) sel.selected.add(f);
    } else {
      for (const f of universe) if (f.startsWith(`${dir}/`)) sel.selected.add(f);
    }
  }
  if (found.paths.length === 0 && found.dirs.length === 0) {
    sel.unknown.push(`runner ${runner}: seleção não reconstruível`);
  }
}

// Invocação só conta em posição de comando do segmento: echo/comentário
// citando `npm run x` não expande script nenhum, e invocação neutralizada
// por || true reprova nomeada em vez de contar como gate.
function expandInvocations(
  command: string,
  scripts: Record<string, string>,
  sel: Selection,
  source: string,
  visited: Set<string>,
): void {
  const segments = commandSegments(command);
  segments.forEach((segment, index) => {
    const { word, args } = segmentCommand(segment.text);
    const rest = args.filter((a) => !/^\d*>&\d+$/.test(a) && !/^\d*>/.test(a));
    if (word === "npm") {
      const runAt = rest.findIndex((a) => a === "run");
      const flagsBeforeRun =
        runAt > 0 && rest.slice(0, runAt).every((a) => a.startsWith("-"));
      if (runAt === 0 || flagsBeforeRun) {
        const name = rest[runAt + 1] ?? "";
        if (!/^[A-Za-z0-9:_-]+$/.test(name)) {
          sel.unknown.push(
            `${source}: npm run sem script legível: ${segment.text}`,
          );
          return;
        }
        if (neutralizedByNext(segments, index)) {
          sel.unknown.push(
            `${source}: npm run ${name} neutralizado por || true/echo: ${segment.text}`,
          );
          return;
        }
        const dashDash = rest.indexOf("--", runAt + 2);
        const extraArgs =
          dashDash >= 0 ? rest.slice(dashDash + 1).join(" ") : "";
        expandScript(name, scripts, sel, visited, extraArgs);
        return;
      }
    }
    if (word === "node") {
      const runner = rest.find((a) => /^tools\/[A-Za-z0-9_./-]+\.mjs$/.test(a));
      if (
        runner &&
        rest.indexOf(runner) === rest.findIndex((a) => !a.startsWith("-"))
      ) {
        if (neutralizedByNext(segments, index)) {
          sel.unknown.push(
            `${source}: runner ${runner} neutralizado por || true/echo: ${segment.text}`,
          );
          return;
        }
        expandRunner(runner, sel, source);
        return;
      }
    }
    if (
      (/\bnpm run\b/.test(segment.text) ||
        /\bnode tools\/[A-Za-z0-9_./-]+\.mjs\b/.test(segment.text)) &&
      !NON_TEST_COMMANDS.has(word)
    ) {
      sel.unknown.push(
        `${source}: invocação fora de posição de comando: ${segment.text}`,
      );
    }
  });
}

function expandScript(
  name: string,
  scripts: Record<string, string>,
  sel: Selection,
  visited: Set<string>,
  extraArgs = "",
  lifecycle = true,
): void {
  const visitKey = `${name} ${extraArgs} ${lifecycle ? "lifecycle" : "direct"}`;
  if (visited.has(visitKey)) return;
  visited.add(visitKey);
  const command = scripts[name];
  if (command === undefined) {
    sel.unknown.push(`package.json: script invocado inexistente: ${name}`);
    return;
  }
  // Lifecycle do npm: `npm run x` roda prex antes e postx depois, mesmo
  // com alvo extra após -- (o alvo vai só para x). Sem expandir, vitest
  // em pre/post era seleção invisível — falso negativo que empurrava o
  // arquivo para a allowlist. O pre/post em si não ganha prepre/postpost:
  // ele roda direto, não via npm run.
  if (lifecycle) {
    for (const phase of [`pre${name}`, `post${name}`]) {
      if (scripts[phase] !== undefined) {
        expandScript(phase, scripts, sel, visited, "", false);
      }
    }
  }
  if (extraArgs) {
    // `npm run test -- <alvo>`: o alvo substitui a suíte inteira. Script
    // composto (npm run/node runner dentro) com alvo extra não é
    // reconstruível sem adivinhar onde o alvo cai: reprova nomeado.
    const composite = commandSegments(command).some((segment) => {
      const { word, args } = segmentCommand(segment.text);
      return (
        (word === "npm" && args.includes("run")) ||
        (word === "node" &&
          args.some((a) => /^tools\/[A-Za-z0-9_./-]+\.mjs$/.test(a)))
      );
    });
    if (composite) {
      sel.unknown.push(
        `script ${name}: alvo extra em script composto: ${command}`,
      );
      return;
    }
    addPathsFromCommand(`vitest --run ${extraArgs}`, sel, `script ${name}`);
    return;
  }
  addPathsFromCommand(command, sel, `script ${name}`);
  expandInvocations(command, scripts, sel, `script ${name}`, visited);
}

// Condição `if:` avaliada para pull_request em três valores: true roda em
// PR, false nunca roda em PR, null não dá para provar (label, matrix,
// steps.*, inputs.*). Antes só `event_name != 'pull_request'` com aspas
// simples excluía: `== 'push'`, aspas duplas e label contavam como gate.
// Fork é a exceção declarada da semântica (selecionado = algum gate de PR,
// não todo PR): head.repo == github.repository conta como true.
type TriBool = boolean | null;

function evalPrCondition(rawExpr: string): TriBool {
  let expr = rawExpr.trim();
  const wrapped = expr.match(/^\$\{\{([\s\S]*)\}\}$/);
  if (wrapped) expr = wrapped[1].trim();
  if (
    (expr.startsWith('"') && expr.endsWith('"')) ||
    (expr.startsWith("'") && expr.endsWith("'"))
  ) {
    expr = expr.slice(1, -1).trim();
    const inner = expr.match(/^\$\{\{([\s\S]*)\}\}$/);
    if (inner) expr = inner[1].trim();
  }
  interface Tok {
    kind: "str" | "ident" | "op";
    value: string;
  }
  const toks: Tok[] = [];
  for (let i = 0; i < expr.length; i++) {
    const c = expr[i];
    if (/\s/.test(c)) continue;
    if (c === "'" || c === '"') {
      let value = "";
      for (i++; i < expr.length && expr[i] !== c; i++) {
        if (expr[i] === "'" && expr[i + 1] === "'") {
          value += "'";
          i++;
        } else value += expr[i];
      }
      toks.push({ kind: "str", value });
      continue;
    }
    const two = expr.slice(i, i + 2);
    if (["==", "!=", ">=", "<=", "&&", "||"].includes(two)) {
      toks.push({ kind: "op", value: two });
      i++;
      continue;
    }
    if ("()!,<>".includes(c)) {
      toks.push({ kind: "op", value: c });
      continue;
    }
    const ident = expr.slice(i).match(/^[A-Za-z0-9_.*-]+/);
    if (ident) {
      toks.push({ kind: "ident", value: ident[0] });
      i += ident[0].length - 1;
      continue;
    }
    return null;
  }
  type Val =
    | { kind: "bool"; value: TriBool }
    | { kind: "str"; value: string | null; path?: string };
  let pos = 0;
  const peek = () => toks[pos];
  const and3 = (a: TriBool, b: TriBool): TriBool =>
    a === false || b === false ? false : a === true && b === true ? true : null;
  const or3 = (a: TriBool, b: TriBool): TriBool =>
    a === true || b === true ? true : a === false && b === false ? false : null;
  const toBool = (v: Val): TriBool =>
    v.kind === "bool" ? v.value : v.value === null ? null : v.value !== "";
  function parseOr(): Val {
    let left = parseAnd();
    while (peek()?.value === "||") {
      pos++;
      left = { kind: "bool", value: or3(toBool(left), toBool(parseAnd())) };
    }
    return left;
  }
  function parseAnd(): Val {
    let left = parseComparison();
    while (peek()?.value === "&&") {
      pos++;
      left = {
        kind: "bool",
        value: and3(toBool(left), toBool(parseComparison())),
      };
    }
    return left;
  }
  function parseComparison(): Val {
    const left = parseUnary();
    const op = peek();
    if (!op || !["==", "!=", ">", "<", ">=", "<="].includes(op.value)) {
      return left;
    }
    pos++;
    const right = parseUnary();
    // Exceção declarada fork: mesmo-repo conta como roda em PR.
    const paths = [left, right].map((v) =>
      v.kind === "str" ? v.path : undefined,
    );
    if (
      paths.includes("github.event.pull_request.head.repo.full_name") &&
      paths.includes("github.repository")
    ) {
      return { kind: "bool", value: op.value === "==" ? true : op.value === "!=" ? false : null };
    }
    if (left.kind === "str" && right.kind === "str") {
      if (left.value === null || right.value === null) {
        return { kind: "bool", value: null };
      }
      const cmp =
        op.value === "=="
          ? left.value === right.value
          : op.value === "!="
            ? left.value !== right.value
            : op.value === ">"
              ? left.value > right.value
              : op.value === "<"
                ? left.value < right.value
                : op.value === ">="
                  ? left.value >= right.value
                  : left.value <= right.value;
      return { kind: "bool", value: cmp };
    }
    const lb = toBool(left);
    const rb = toBool(right);
    if (lb === null || rb === null) return { kind: "bool", value: null };
    return {
      kind: "bool",
      value: op.value === "==" ? lb === rb : op.value === "!=" ? lb !== rb : null,
    };
  }
  function parseUnary(): Val {
    if (peek()?.value === "!") {
      pos++;
      const inner = toBool(parseUnary());
      return { kind: "bool", value: inner === null ? null : !inner };
    }
    return parseAtom();
  }
  function parseAtom(): Val {
    const tok = toks[pos++];
    if (!tok) return { kind: "bool", value: null };
    if (tok.value === "(") {
      const inner = parseOr();
      if (peek()?.value === ")") pos++;
      else return { kind: "bool", value: null };
      return inner;
    }
    if (tok.kind === "str") return { kind: "str", value: tok.value };
    if (tok.kind === "ident") {
      if (peek()?.value === "(") {
        // Chamada de função: consome argumentos balanceados.
        let depth = 0;
        while (pos < toks.length) {
          const t = toks[pos++];
          if (t.value === "(") depth++;
          else if (t.value === ")" && --depth === 0) break;
        }
        if (tok.value === "always" || tok.value === "success") {
          return { kind: "bool", value: true };
        }
        if (tok.value === "failure" || tok.value === "cancelled") {
          return { kind: "bool", value: false };
        }
        return { kind: "bool", value: null };
      }
      if (tok.value === "true") return { kind: "bool", value: true };
      if (tok.value === "false") return { kind: "bool", value: false };
      if (tok.value === "github.event_name") {
        return { kind: "str", value: "pull_request", path: tok.value };
      }
      return { kind: "str", value: null, path: tok.value };
    }
    return { kind: "bool", value: null };
  }
  if (toks.length === 0) return null;
  const result = toBool(parseOr());
  return pos === toks.length ? result : null;
}

function isTestCommand(command: string): boolean {
  return commandSegments(command).some((segment) => {
    const { word, args } = segmentCommand(segment.text);
    return (
      word === "vitest" ||
      (word === "npm" && args.includes("run")) ||
      (word === "node" &&
        args.some(
          (a) =>
            /^tools\/[A-Za-z0-9_./-]+\.mjs$/.test(a) &&
            // Reporter pos-teste (wiring15/17/18): le o JSON e reprova
            // skip, mas nao seleciona arquivo de teste nenhum; o if
            // always()+outcome dele nao e selecao nao provada.
            a !== "tools/ci/e2e-skip-summary.mjs",
        ))
    );
  });
}

// Lê um workflow por indentação relativa (job/step não têm indentação
// fixa assumida): primeiro nível sob jobs: é job, primeiro `- ` sob steps:
// é step. Condição false exclui; condição não provada sobre step de teste
// reprova nomeada e não conta; sobre step não-teste (cache, upload) é
// ignorada.
function selectionFromWorkflow(
  text: string,
  scripts: Record<string, string>,
  source: string,
  sel: Selection,
): void {
  const lines = text.split("\n");
  let inJobs = false;
  let jobIndent: number | null = null;
  let inSteps = false;
  let stepsIndent: number | null = null;
  let stepItemIndent: number | null = null;
  let jobCond: TriBool = true;
  let stepCond: TriBool = true;
  let jobCondExpr = "";
  let stepCondExpr = "";
  for (let i = 0; i < lines.length; i++) {
    const raw = lines[i];
    const trimmed = raw.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    const indent = raw.length - raw.trimStart().length;
    if (!inJobs) {
      if (indent === 0 && /^jobs:\s*$/.test(trimmed)) inJobs = true;
      continue;
    }
    if (indent === 0) break; // nova chave de topo: jobs acabou
    if (jobIndent === null) jobIndent = indent;
    if (indent === jobIndent && /^[A-Za-z0-9_-]+:\s*(#.*)?$/.test(trimmed)) {
      inSteps = false;
      stepsIndent = null;
      stepItemIndent = null;
      jobCond = true;
      stepCond = true;
      jobCondExpr = "";
      stepCondExpr = "";
      continue;
    }
    if (indent < jobIndent) continue;
    let content = trimmed;
    let contentIndent = indent;
    if (trimmed === "steps:" && !inSteps) {
      inSteps = true;
      stepsIndent = indent;
      continue;
    }
    if (inSteps && trimmed.startsWith("- ")) {
      if (stepItemIndent === null) stepItemIndent = indent;
      if (indent === stepItemIndent) {
        stepCond = true;
        stepCondExpr = "";
        content = trimmed.slice(2).trim();
        contentIndent = indent + 2;
      }
    }
    const ifMatch = content.match(/^if:\s*(.*)$/);
    if (ifMatch) {
      let expr = ifMatch[1].trim();
      if (/^[|>][+-]?$/.test(expr)) {
        const parts: string[] = [];
        for (let j = i + 1; j < lines.length; j++) {
          const l = lines[j];
          if (!l.trim()) continue;
          if (l.length - l.trimStart().length <= contentIndent) break;
          parts.push(l.trim());
          i = j;
        }
        expr = parts.join(" ");
      }
      const cond = evalPrCondition(expr);
      if (inSteps && stepItemIndent !== null && contentIndent > (stepsIndent ?? 0)) {
        stepCond = cond;
        stepCondExpr = expr;
      } else {
        jobCond = cond;
        jobCondExpr = expr;
      }
      continue;
    }
    const runMatch = content.match(/^run:\s*(.*)$/);
    if (!runMatch) continue;
    let command = runMatch[1].trim();
    if (/^[|>][+-]?$/.test(command)) {
      const block: string[] = [];
      for (let j = i + 1; j < lines.length; j++) {
        const l = lines[j];
        if (l.trim() === "") {
          block.push("");
          continue;
        }
        const lIndent = l.length - l.trimStart().length;
        if (lIndent <= contentIndent) break;
        block.push(l.trim());
        i = j;
      }
      // YAML folded (>-) junta linhas com espaço; literal (|) mantém
      // newline, que é separador de comando de verdade.
      command = block.join(command.startsWith(">") ? " " : "\n");
    }
    const combined: TriBool =
      jobCond === false || stepCond === false
        ? false
        : jobCond === true && stepCond === true
          ? true
          : null;
    if (combined === false) continue;
    if (combined === null) {
      if (isTestCommand(command)) {
        sel.unknown.push(
          `${source}: if não provado para pull_request em step de teste ` +
            `(job: ${jobCondExpr || "-"}; step: ${stepCondExpr || "-"}): ${command.split("\n")[0]}`,
        );
      }
      continue;
    }
    addPathsFromCommand(command, sel, source);
    expandInvocations(command, scripts, sel, source, new Set());
  }
}

function reconstructSelection(): Selection {
  const sel: Selection = { selected: new Set(), unknown: [] };
  const pkg = JSON.parse(readFileSync(resolve(ROOT, "package.json"), "utf8"));
  const scripts: Record<string, string> = pkg.scripts ?? {};
  const workflowsDir = resolve(ROOT, ".github/workflows");
  const texts = new Map<string, string>();
  for (const file of readdirSync(workflowsDir).sort()) {
    if (!/\.ya?ml$/.test(file)) continue;
    texts.set(file, readFileSync(join(workflowsDir, file), "utf8"));
  }
  // Seleção de PR: workflow com trigger pull_request E workflow reusable
  // chamado por ele via `uses: ./.github/workflows/x.yml` (aggregator
  // Required Gate chama security/ssot/heavy; sem isto os guards das
  // suítes chamadas nascem "não selecionados" mesmo rodando em PR).
  // Recursivo, fail-closed: uses local para arquivo inexistente reprova.
  const queue: string[] = [];
  const seen = new Set<string>();
  for (const [file, text] of texts) {
    const head = text.split("\njobs:")[0];
    if (/^\s*pull_request(?:_target)?:/m.test(head)) queue.push(file);
  }
  while (queue.length > 0) {
    const file = queue.shift()!;
    if (seen.has(file)) continue;
    seen.add(file);
    const text = texts.get(file)!;
    for (const m of text.matchAll(
      /^\s*uses:\s*\.\/\.github\/workflows\/([A-Za-z0-9_.-]+\.ya?ml)\s*$/gm,
    )) {
      if (!texts.has(m[1])) {
        sel.unknown.push(
          `.github/workflows/${file}: uses local inexistente: ${m[1]}`,
        );
      } else if (!seen.has(m[1])) {
        queue.push(m[1]);
      }
    }
    selectionFromWorkflow(text, scripts, `.github/workflows/${file}`, sel);
  }
  return sel;
}

interface Allowlist {
  ceilings: Record<string, number>;
  entries: { path: string; reason: string; theme?: string }[];
}

function loadAllowlist(file: string): Allowlist {
  return JSON.parse(
    readFileSync(resolve(ROOT, `tests/architecture/${file}`), "utf8"),
  );
}

const allowlists: { file: string; data: Allowlist }[] = [
  { file: "guard-selection-allowlist.json", data: loadAllowlist("guard-selection-allowlist.json") },
  { file: "guard-selection-src-allowlist.json", data: loadAllowlist("guard-selection-src-allowlist.json") },
];
const allEntries = allowlists.flatMap((a) => a.data.entries);

describe("guard-selection ratchet", () => {
  const sel = reconstructSelection();

  it("parser lê todas as fontes de seleção de PR (fail-closed)", () => {
    expect(sel.unknown).toEqual([]);
    expect(sel.selected.size).toBeGreaterThan(30);
  });

  it("path trigger não conta como seleção", () => {
    // dependency-audit-residuals só dispara security-scan por paths:.
    if (universeSet.has("tests/security/dependency-audit-residuals.test.ts")) {
      expect(
        sel.selected.has("tests/security/dependency-audit-residuals.test.ts"),
      ).toBe(false);
    }
  });

  it("todo guard está selecionado ou na allowlist com motivo válido", () => {
    const allowed = new Map(allEntries.map((e) => [e.path, e]));
    const unaccounted = universe.filter(
      (f) => !sel.selected.has(f) && !allowed.has(f),
    );
    expect(unaccounted).toEqual([]);
    for (const entry of allEntries) {
      expect(REASONS.has(entry.reason), entry.path).toBe(true);
      if (entry.reason === "aguarda-tema") {
        expect(entry.theme, entry.path).toBeTruthy();
      }
    }
  });

  it("allowlists sem entrada stale e nos tetos exatos (folga reprova)", () => {
    const stale = allEntries
      .map((e) => e.path)
      .filter((p) => !universeSet.has(p) || sel.selected.has(p));
    expect(stale).toEqual([]);
    expect(new Set(allEntries.map((e) => e.path)).size).toBe(allEntries.length);
    for (const { file, data } of allowlists) {
      const paths = data.entries.map((e) => e.path);
      expect(paths, file).toEqual([...paths].sort());
    }
    const [testsAllowlist, srcAllowlist] = allowlists.map((a) => a.data);
    for (const area of ["tests/architecture", "tests/security"]) {
      const count = testsAllowlist.entries.filter((e) =>
        e.path.startsWith(`${area}/`),
      ).length;
      expect(count, area).toBe(testsAllowlist.ceilings[area]);
    }
    // Tetos de src/ são exatamente as subáreas, e cada entrada cai numa só.
    expect(Object.keys(srcAllowlist.ceilings).sort()).toEqual(
      [...SRC_SUBAREAS].sort(),
    );
    for (const entry of srcAllowlist.entries) {
      expect(entry.path.startsWith("src/"), entry.path).toBe(true);
    }
    for (const sub of SRC_SUBAREAS) {
      const count = srcAllowlist.entries.filter(
        (e) => srcSubarea(e.path) === sub,
      ).length;
      expect(count, sub).toBe(srcAllowlist.ceilings[sub]);
    }
  });

  it("anti-super-seleção: string fora de array nomeado não seleciona", () => {
    const example = [
      '// exemplo: "src/modules/mobility" e "src/core/admin/x.spec.ts"',
      'const NOTE = "src/shared/utils";',
      'const ACTIVE_OWNER_ROOTS = ["src/core/auth"];',
      "for (const root of ACTIVE_OWNER_ROOTS) collect(root);",
      "spawnSync(vitestCli, ['--run', 'src/core/maps']);",
    ].join("\n");
    const found = extractRunnerSelection(example);
    expect(found.dirs.sort()).toEqual(["src/core/auth", "src/core/maps"]);
    expect(found.paths).toEqual([]);
    // Glob de eslint/prettier em comando não-vitest não seleciona nada.
    const sel2: Selection = { selected: new Set(), unknown: [] };
    addPathsFromCommand("npx eslint 'src/**/*.{ts,tsx}'", sel2, "teste");
    expect(sel2.selected.size).toBe(0);
    // .spec.tsx explícito seleciona inteiro, sem truncar para .spec.ts
    // (workflow e array de runner — os 5 stale que a baseline absorveu).
    const tsx = "src/app/pages/__tests__/BuscaPage.spec.tsx";
    const sel3: Selection = { selected: new Set(), unknown: [] };
    addPathsFromCommand(`npx vitest --run ${tsx}`, sel3, "teste");
    expect([...sel3.selected]).toEqual([tsx]);
    const runner = extractRunnerSelection(
      `const EXPLICIT_MVP_CONTRACTS = ["${tsx}"];\nfor (const f of EXPLICIT_MVP_CONTRACTS) run(f);`,
    );
    expect(runner.paths).toEqual([tsx]);
    expect(runner.dirs).toEqual([]);
    // Registry: array exportado nao e morto; filtro onlyNames le so o
    // importado (array vizinho nao importado nao empresta selecao).
    const registry = [
      `export const ARCHITECTURE_GATE_FILES = ["tests/architecture/guard-selection-ratchet.test.ts"];`,
      'export const EXPLICIT_MVP_CONTRACTS = ["tests/security/outro.test.ts"];',
    ].join("\n");
    const onlyArch = extractRunnerSelection(
      registry,
      new Set(["ARCHITECTURE_GATE_FILES"]),
    );
    expect(onlyArch.paths).toEqual(["tests/architecture/guard-selection-ratchet.test.ts"]);
    expect(onlyArch.unknown).toEqual([]);
    const dead = extractRunnerSelection(
      `const ARCHITECTURE_GATE_FILES = ["tests/architecture/guard-selection-ratchet.test.ts"];`,
    );
    expect(dead.paths).toEqual([]);
    expect(dead.unknown.join(" ")).toContain("morto");
  });

  it("segmentação: echo/comentário/eslint vizinho não seleciona; || true reprova", () => {
    const target = "tests/architecture/guard-selection-ratchet.test.ts";
    const run = (command: string): Selection => {
      const sel: Selection = { selected: new Set(), unknown: [] };
      addPathsFromCommand(command, sel, "teste");
      return sel;
    };
    // Echo e comentário citando vitest/path: nada seleciona, nada reprova.
    for (const command of [
      `echo vitest --run ${target}`,
      `# vitest --run ${target}\nnpx eslint 'src/**/*.{ts,tsx}'`,
      `grep -r vitest ${target}`,
      "echo vitest --run && ls",
    ]) {
      const sel = run(command);
      expect([...sel.selected], command).toEqual([]);
      expect(sel.unknown, command).toEqual([]);
    }
    // Segmento vizinho de eslint não empresta glob/path ao segmento vitest,
    // nem recebe seleção dele.
    const mixed = run(
      `npx eslint 'tests/security/*.test.ts' && npx vitest --run ${target}`,
    );
    expect([...mixed.selected]).toEqual([target]);
    expect(mixed.unknown).toEqual([]);
    // || true / || echo engole a falha: reprova nomeado e não conta.
    for (const suffix of ["|| true", "|| echo falhou", "|| exit 0"]) {
      const sel = run(`npx vitest --run ${target} ${suffix}`);
      expect([...sel.selected], suffix).toEqual([]);
      expect(sel.unknown, suffix).toHaveLength(1);
      expect(sel.unknown[0]).toContain("neutralizado");
    }
    // Grupo que propaga a falha conta normalmente.
    const group = run(
      `npx vitest --run ${target} || { echo falhou; exit 1; }`,
    );
    expect([...group.selected]).toEqual([target]);
    expect(group.unknown).toEqual([]);
    // Continuação de linha bash (\) e PowerShell (crase) é um comando só.
    for (const continuation of ["\\", "`"]) {
      const sel = run(
        [
          "npx vitest --run " + continuation,
          `  ${target} ${continuation}`,
          "  --pool=threads",
        ].join("\n"),
      );
      expect([...sel.selected], continuation).toEqual([target]);
      expect(sel.unknown, continuation).toEqual([]);
    }
    // Invocação npm só em posição de comando; neutralizada reprova.
    const scripts = { fake: `vitest --run ${target}` };
    const invoke = (command: string): Selection => {
      const sel: Selection = { selected: new Set(), unknown: [] };
      expandInvocations(command, scripts, sel, "teste", new Set());
      return sel;
    };
    expect([...invoke("echo npm run fake").selected]).toEqual([]);
    expect(invoke("echo npm run fake").unknown).toEqual([]);
    const neutralized = invoke("npm run fake || true");
    expect([...neutralized.selected]).toEqual([]);
    expect(neutralized.unknown).toHaveLength(1);
    expect([...invoke("npm run fake && echo ok").selected]).toEqual([target]);
  });

  it("latentes: glob inteiro, --exclude subtrai, flag de filtro reprova, .mjs no universo", () => {
    const target = "tests/architecture/guard-selection-ratchet.test.ts";
    const run = (command: string): Selection => {
      const sel: Selection = { selected: new Set(), unknown: [] };
      addPathsFromCommand(command, sel, "teste");
      return sel;
    };
    // Glob casa o padrão inteiro, não prefixo: ssot-*.test.ts na raiz de
    // tests/ não seleciona nada do universo (antes prefixo marcaria
    // tests/ssot-foo/bar.test.ts se existisse), e **/ cruza diretório.
    const ssot = run("vitest --run --passWithNoTests tests/ssot-*.test.ts");
    expect([...ssot.selected]).toEqual([]);
    expect(ssot.unknown).toEqual([]);
    const nested = run(
      "vitest --run 'tests/architecture/guard-selection-*.test.ts'",
    );
    expect([...nested.selected]).toEqual([target]);
    expect(nested.unknown).toEqual([]);
    const brace = run(
      "vitest --run 'tests/architecture/guard-selection-ratchet.test.{ts,tsx}'",
    );
    expect([...brace.selected]).toEqual([target]);
    // Extensão que não casa não seleciona (prefixo selecionaria), e
    // **/ cruza diretório (inclusive zero).
    const wrongExt = run(
      "vitest --run 'tests/architecture/guard-selection-*.test.tsx'",
    );
    expect([...wrongExt.selected]).toEqual([]);
    expect(wrongExt.unknown).toEqual([]);
    const deep = run("vitest --run 'tests/**/guard-selection-ratchet.test.ts'");
    expect([...deep.selected]).toEqual([target]);
    expect(deep.unknown).toEqual([]);
    // --exclude: valor não é alvo e subtrai do segmento (path e glob).
    for (const exclude of [
      `--exclude ${target}`,
      "--exclude 'tests/architecture/guard-*.test.ts'",
    ]) {
      const sel = run(`vitest --run tests/architecture ${exclude}`);
      expect(sel.selected.has(target), exclude).toBe(false);
      expect(sel.selected.size, exclude).toBeGreaterThan(0);
      expect(sel.unknown, exclude).toEqual([]);
    }
    const excludeDir = run(
      "vitest --run tests/architecture --exclude=tests/architecture",
    );
    expect([...excludeDir.selected]).toEqual([]);
    expect(excludeDir.unknown).toEqual([]);
    const onlyExcluded = run(`vitest --run ${target} --exclude ${target}`);
    expect([...onlyExcluded.selected]).toEqual([]);
    expect(onlyExcluded.unknown).toEqual([]);
    // Flag de filtro que o parser não reconstrói reprova nomeado e não
    // conta o alvo como gate; valor dela não vira alvo.
    for (const flag of [
      "--shard 1/3",
      "--changed HEAD~1",
      `--related ${target}`,
      "-t guard",
      "--testNamePattern guard",
      "--project unit",
    ]) {
      const sel = run(`vitest --run ${target} ${flag}`);
      expect([...sel.selected], flag).toEqual([]);
      expect(sel.unknown, flag).toHaveLength(1);
      expect(sel.unknown[0], flag).toContain("flag de filtro");
    }
    // Valor de flag conhecida não é alvo; flag desconhecida antes de
    // alvo reprova em vez de adivinhar se o token é valor ou alvo.
    const config = run(`vitest --run --config ${target} ${target}`);
    expect([...config.selected]).toEqual([target]);
    expect(config.unknown).toEqual([]);
    const unknownFlag = run(`vitest --run --inventada ${target}`);
    expect([...unknownFlag.selected]).toEqual([]);
    expect(unknownFlag.unknown).toHaveLength(1);
    expect(unknownFlag.unknown[0]).toContain("flag desconhecida");
    // --passWithNoTests com alvo/glob sem match no disco é verde vazio.
    for (const command of [
      "vitest --run --passWithNoTests tests/architecture/nao-existe.test.ts",
      "vitest --run 'tests/architecture/nao-existe-*.test.ts' --passWithNoTests",
    ]) {
      const sel = run(command);
      expect(sel.unknown, command).toHaveLength(1);
      expect(sel.unknown[0], command).toContain("passWithNoTests");
    }
    // Watch sem --run/run não é gate.
    const watch = run(`vitest ${target}`);
    expect([...watch.selected]).toEqual([]);
    expect(watch.unknown).toHaveLength(1);
    expect(watch.unknown[0]).toContain("watch");
    // Filtro por substring seleciona quem casa; sem match reprova.
    const substring = run("vitest --run guard-selection-ratchet");
    expect([...substring.selected]).toEqual([target]);
    expect(substring.unknown).toEqual([]);
    expect(run("vitest --run filtro-que-nao-existe-xyz").unknown).toHaveLength(1);
    // .test.mjs está no universo e contabilizado (não selecionado hoje:
    // entrada diagnostics-only, teto architecture 207→209).
    for (const mjs of [
      "tests/architecture/core-platform-access-analyzer.test.mjs",
      "tests/architecture/core-platform-ownership-validator.test.mjs",
    ]) {
      expect(universeSet.has(mjs), mjs).toBe(true);
      expect(sel.selected.has(mjs), mjs).toBe(false);
      expect(allEntries.some((e) => e.path === mjs), mjs).toBe(true);
    }
    // Seleção explícita de .test.mjs também é lida inteira.
    const mjsSel = run(
      "vitest --run tests/architecture/core-platform-access-analyzer.test.mjs",
    );
    expect([...mjsSel.selected]).toEqual([
      "tests/architecture/core-platform-access-analyzer.test.mjs",
    ]);
    expect(mjsSel.unknown).toEqual([]);
  });

  it("restantes: pre/post expande, if de workflow avalia, runner é por tokens", () => {
    const target = "tests/architecture/guard-selection-ratchet.test.ts";
    const other = "tests/security/dependency-audit-residuals.test.ts";
    // pre/post: lifecycle do npm roda junto, também com alvo extra; o
    // pre em si não ganha prepre (roda direto, não via npm run).
    const scripts = {
      fake: `vitest --run ${target}`,
      prefake: `vitest --run ${other}`,
      postfake: "echo fim",
      preprefake: `vitest --run ${target}`,
    };
    const viaScript = (command: string): Selection => {
      const sel: Selection = { selected: new Set(), unknown: [] };
      expandInvocations(command, scripts, sel, "teste", new Set());
      return sel;
    };
    const lifecycle = viaScript("npm run fake");
    expect([...lifecycle.selected].sort()).toEqual([target, other].sort());
    expect(lifecycle.unknown).toEqual([]);
    const withTarget = viaScript(`npm run fake -- ${target}`);
    expect(withTarget.selected.has(other)).toBe(true);
    expect(withTarget.unknown).toEqual([]);
    // if: avaliado para pull_request, indentação relativa (4/8 aqui, não
    // 2/6), aspas duplas e ${{ }} reconhecidos.
    const workflow = (jobIf: string, stepIf: string): Selection => {
      const sel: Selection = { selected: new Set(), unknown: [] };
      selectionFromWorkflow(
        [
          "on:",
          "  pull_request:",
          "jobs:",
          "    gate:",
          ...(jobIf ? [`        if: ${jobIf}`] : []),
          "        runs-on: ubuntu-latest",
          "        steps:",
          "            - name: cache",
          "              if: steps.cache.outputs.cache-hit != 'true'",
          "              run: npx playwright install chromium",
          "            - name: teste",
          ...(stepIf ? [`              if: ${stepIf}`] : []),
          `              run: npx vitest --run ${target}`,
        ].join("\n"),
        {},
        "teste.yml",
        sel,
      );
      return sel;
    };
    for (const [jobIf, stepIf] of [
      ["", ""],
      ["", "always()"],
      ["github.event_name == 'pull_request'", ""],
      ["", 'github.event_name != "push"'],
      ["${{ github.event_name == 'push' || github.event.pull_request.head.repo.full_name == github.repository }}", ""],
    ] as const) {
      const sel = workflow(jobIf, stepIf);
      expect([...sel.selected], `${jobIf} / ${stepIf}`).toEqual([target]);
      expect(sel.unknown, `${jobIf} / ${stepIf}`).toEqual([]);
    }
    for (const [jobIf, stepIf] of [
      ["github.event_name == 'push'", ""],
      ["", "github.event_name != 'pull_request'"],
      ["", 'github.event_name != "pull_request"'],
      ["", "failure()"],
      ["github.event_name == 'workflow_dispatch'", "always()"],
    ] as const) {
      const sel = workflow(jobIf, stepIf);
      expect([...sel.selected], `${jobIf} / ${stepIf}`).toEqual([]);
      expect(sel.unknown, `${jobIf} / ${stepIf}`).toEqual([]);
    }
    // Condição não provada sobre step de teste: reprova e não conta.
    // Sobre step de cache (não-teste) acima, já passou sem reprovar.
    for (const stepIf of [
      "contains(github.event.pull_request.labels.*.name, 'ci')",
      "matrix.shard == '1'",
      "inputs.run_tests == true",
    ]) {
      const sel = workflow("", stepIf);
      expect([...sel.selected], stepIf).toEqual([]);
      expect(sel.unknown, stepIf).toHaveLength(1);
      expect(sel.unknown[0], stepIf).toContain("if não provado");
    }
    // Summary de skip com if always()+outcome: reporter, nao selecao.
    const summarySel: Selection = { selected: new Set(), unknown: [] };
    selectionFromWorkflow(
      [
        "on:",
        "  pull_request:",
        "jobs:",
        "    gate:",
        "        runs-on: ubuntu-latest",
        "        steps:",
        "            - name: summary",
        "              if: always() && (steps.e2e.outcome == 'success' || steps.e2e.outcome == 'failure')",
        "              run: node tools/ci/e2e-skip-summary.mjs --baseline ssot-public",
        "            - name: encadeado",
        "              if: matrix.shard == '1'",
        `              run: npx vitest --run ${target} && node tools/ci/e2e-skip-summary.mjs --baseline x`,
      ].join("\n"),
      {},
      "teste.yml",
      summarySel,
    );
    expect([...summarySel.selected]).toEqual([]);
    expect(summarySel.unknown).toHaveLength(1);
    expect(summarySel.unknown[0]).toContain("vitest");
    // Runner por tokens: colchete em string/comentário não distorce,
    // array morto/condicional reprova, label de outra ferramenta em
    // PHASE1_COMMANDS não vira diretório, --run em comentário/variável
    // morta não seleciona.
    const tricky = extractRunnerSelection(
      [
        'const EXPLICIT_MVP_CONTRACTS = [',
        `  "${target}", // ] fecha nada aqui`,
        '  "src/core/auth",',
        "];",
        "for (const f of EXPLICIT_MVP_CONTRACTS) run(f);",
        `// spawnSync(vitestCli, ['--run', '${other}'])`,
        `const morto = [vitestCli, '--run', '${other}'];`,
      ].join("\n"),
    );
    expect(tricky.paths).toEqual([target]);
    expect(tricky.dirs).toEqual(["src/core/auth"]);
    expect(tricky.unknown).toHaveLength(1);
    expect(tricky.unknown[0]).toContain("morto");
    const deadArray = extractRunnerSelection(
      `const ACTIVE_OWNER_ROOTS = ["src/core/auth"];`,
    );
    expect(deadArray.dirs).toEqual([]);
    expect(deadArray.unknown).toHaveLength(1);
    expect(deadArray.unknown[0]).toContain("morto");
    const conditional = extractRunnerSelection(
      [
        'const ACTIVE_OWNER_ROOTS = process.env.X ? ["src/core/auth"] : [];',
        "for (const r of ACTIVE_OWNER_ROOTS) collect(r);",
      ].join("\n"),
    );
    expect(conditional.dirs).toEqual([]);
    expect(conditional.unknown).toHaveLength(1);
    const phase1 = extractRunnerSelection(
      [
        "const PHASE1_COMMANDS = [",
        '  ["lint", "npm", ["run", "-s", "lint", "src/core/auth"]],',
        `  ["vitest", "npm", ["exec", "--", "vitest", "run", "${target}"]],`,
        "];",
        "for (const c of PHASE1_COMMANDS) run(c);",
      ].join("\n"),
    );
    expect(phase1.paths).toEqual([target]);
    expect(phase1.dirs).toEqual([]);
    expect(phase1.unknown).toEqual([]);
    const dynamic = extractRunnerSelection(
      [
        'const ACTIVE_OWNER_ROOTS = [...extra, "src/core/auth"];',
        "for (const r of ACTIVE_OWNER_ROOTS) collect(r);",
      ].join("\n"),
    );
    expect(dynamic.unknown).toHaveLength(1);
    expect(dynamic.unknown[0]).toContain("dinâmico");
  });

  it("este guard está selecionado", () => {
    const self = relative(ROOT, resolve(ROOT, __filename)).replace(/\\/g, "/");
    expect(sel.selected.has(self)).toBe(true);
  });
});
