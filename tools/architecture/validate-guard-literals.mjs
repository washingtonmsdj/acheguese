#!/usr/bin/env node
/**
 * validate-guard-literals.mjs — gate de literais frágeis em guards textuais
 * (somente leitura no repo; ver tests/README.md, seção do gate).
 *
 * Problema: guards textuais (arquitetura/segurança/regressão/UI/release e
 * contract specs em src/) leem fonte como texto e
 * afirmam `expect(source).toContain('foo("bar"')`. Se o formatador quebra a
 * chamada em várias linhas (`foo(\n  "bar",\n)`), o literal some sem o código
 * mudar de comportamento:
 *   - asserção positiva vira vermelho falso (stale de formatação);
 *   - asserção negativa (`not.toContain`) passa a não proibir nada
 *     (bypass de formatação — o pior caso, porque fica verde).
 *
 * O scanner extrai os literais de `toContain(...)`, tenta mapear a variável
 * do `expect(...)` para o arquivo-fonte que o guard lê e classifica cada
 * sítio cruzando presença verbatim × presença normalizada (sem whitespace,
 * aspas unificadas). Normalizado é heurística de triagem, não prova: espaços
 * dentro de string do fonte também somem na normalização.
 *
 * Uso (gate, via `npm run validate:guard-literals`):
 *   node tools/architecture/validate-guard-literals.mjs
 *        --fail-on stale-formatting,negative-bypass,negative-hit
 *        --baseline tools/architecture/guard-literals-baseline.json
 * Uso (auditoria): --json/--md/--top/--dirs/--contract-dirs, sem --fail-on.
 *
 * Escopo padrão: tests/{architecture,security,regression,ui,release}
 * inteiros (*.test/*.spec em ts/tsx/mjs) + contract specs de src/
 * (nome com "contract"). src/ inteiro fica fora de propósito: spec
 * comportamental afirma toContain sobre dado, não sobre fonte.
 *
 * Fonte via constante de caminho também mapeia: `read(CONST)`,
 * `fs.readFileSync(path.join(ROOT, "src/..."))`, `join(MIGRATIONS_DIR, X)`
 * e template com constante (`supabase/migrations/${BASELINE}`) resolvem
 * pela declaração da constante mais próxima antes do uso. Sem isso,
 * 264 sítios frágeis caíam em unmapped-fragile só por forma de leitura,
 * escondendo stale/bypass reais atrás de triagem manual.
 *
 * Sujeito fatiado (`source.slice(a, b)`, inline ou via variável) é avaliado
 * sobre o trecho, com âncoras indexOf resolvidas na fonte — nunca sobre o
 * arquivo inteiro. Helper local de trecho (corpo é slice por âncoras
 * indexOf, delegação a outro helper de trecho, ou bloco start/end com
 * offset — ex.: `blockOf`/`sliceFn`/`fnBlock`) também resolve: a chamada
 * `const x = blockOf(source, "assinatura(")` avalia o mesmo trecho que o
 * guard afirma. Helper desconhecido ou âncora dinâmica não resolve.
 * Sujeito transformado (propriedade, split, replace) não mapeia para a
 * fonte completa: cai em unmapped.
 *
 * Categorias acionáveis (stale-formatting, negative-bypass, negative-hit)
 * têm teto zero: qualquer sítio reprova. negative-hit só é acionável com
 * o sujeito fatiado avaliado no trecho (sem isso, 7 falsos positivos na
 * base) e depois dos patches que tratam os sítios reais. As demais são
 * triagem e não reprovam. O baseline
 * é ratchet por contagem dos literais frágeis: só pode diminuir; literal
 * frágil novo reprova até ser reescrito (regex com \s*) ou o baseline ser
 * justificado e atualizado no mesmo PR — nunca subir em silêncio. Folga
 * também reprova: se o estoque medido ficar abaixo do teto, o PR que
 * melhorou baixa o baseline no mesmo ato, senão o estoque poderia voltar
 * a crescer até o teto antigo sem reprovar (ratchet que não se aperta
 * sozinho é só política escrita).
 *
 * Argumento não-literal resolvível também entra: identificador de
 * constante de string, variável de loop/forEach sobre array de literais,
 * concatenação e template só com constantes expandem para os literais
 * reais — sem isso, o padrão `for (const banned of [...])` +
 * `expect(s).not.toContain(banned)` escapava do ratchet e da detecção de
 * bypass/stale (280 sítios não-literais na base). Não resolvível segue
 * contado (nonLiteral/dynamic) como triagem declarada. Escopo
 * inexistente ou vazio, --fail-on com categoria desconhecida (typo) e
 * baseline com chave desconhecida reprovam com exit 1: gate que não
 * escaneou nada, ou cuja categoria acionável ganhou teto escondido, não
 * é verde. expect.soft/poll, comentários na cadeia do expect e arquivos
 * .mts/.cts/.js/.jsx/.cjs também escaneiam.
 *
 * Exit: 0 ok · 2 fail-on presente, baseline excedido ou com folga ·
 * 1 erro de uso/IO.
 * Nunca escreve no repo escaneado; só nos arquivos de saída pedidos.
 */
import { existsSync, readdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { join, relative, resolve } from "node:path";

// ---------------------------------------------------------------- args
const KNOWN_CATEGORIES = new Set([
  "negative-bypass", "stale-formatting", "negative-hit", "source-missing",
  "stale-real-or-mapping", "fragile-passing", "unmapped-fragile",
]);
function parseArgs(argv) {
  const args = {
    root: process.cwd(),
    dirs: [
      "tests/architecture",
      "tests/security",
      "tests/regression",
      "tests/ui",
      "tests/release",
    ],
    contractDirs: ["src"],
    json: null,
    md: null,
    top: 40,
    failOn: [],
    baseline: null,
  };
  for (let i = 2; i < argv.length; i++) {
    const a = argv[i];
    const next = () => {
      if (i + 1 >= argv.length) throw new Error(`falta valor para ${a}`);
      return argv[++i];
    };
    if (a === "--root") args.root = resolve(next());
    else if (a === "--dirs") args.dirs = next().split(",").map((s) => s.trim()).filter(Boolean);
    else if (a === "--contract-dirs") args.contractDirs = next().split(",").map((s) => s.trim()).filter(Boolean);
    else if (a === "--json") args.json = resolve(next());
    else if (a === "--md") args.md = resolve(next());
    else if (a === "--top") args.top = Number(next());
    else if (a === "--fail-on") args.failOn = next().split(",").map((s) => s.trim()).filter(Boolean);
    else if (a === "--baseline") args.baseline = resolve(next());
    else if (a === "--help" || a === "-h") args.help = true;
    else throw new Error(`argumento desconhecido: ${a}`);
  }
  // Typo em --fail-on não pode virar verde: categoria desconhecida reprova.
  for (const c of args.failOn) {
    if (!KNOWN_CATEGORIES.has(c)) throw new Error(`categoria desconhecida em --fail-on: ${c}`);
  }
  if (!Number.isInteger(args.top) || args.top <= 0) {
    throw new Error(`--top deve ser inteiro positivo: ${args.top}`);
  }
  return args;
}

// ------------------------------------------------------- string literal
/** Decodifica escapes comuns sem eval. */
function unescapeLiteral(raw) {
  return raw.replace(/\\(u\{[0-9a-fA-F]+\}|u[0-9a-fA-F]{4}|x[0-9a-fA-F]{2}|.)/gs, (m, esc) => {
    if (esc.startsWith("u{")) return String.fromCodePoint(parseInt(esc.slice(2, -1), 16));
    if (esc.startsWith("u")) return String.fromCharCode(parseInt(esc.slice(1), 16));
    if (esc.startsWith("x")) return String.fromCharCode(parseInt(esc.slice(1), 16));
    return { n: "\n", t: "\t", r: "\r", b: "\b", f: "\f", v: "\v", 0: "\0" }[esc] ?? esc;
  });
}

/**
 * Lê um literal de string a partir de `start` (índice da aspa).
 * Retorna { value, end, quote, dynamic } ou null. Template com ${} é
 * marcado dynamic e o valor é a concatenação das partes estáticas.
 */
function readStringLiteral(src, start) {
  const quote = src[start];
  if (!["'", '"', "`"].includes(quote)) return null;
  let i = start + 1;
  let raw = "";
  let dynamic = false;
  while (i < src.length) {
    const ch = src[i];
    if (ch === "\\") {
      raw += src.slice(i, i + 2);
      i += 2;
      continue;
    }
    if (quote === "`" && ch === "$" && src[i + 1] === "{") {
      dynamic = true;
      // pula a interpolação balanceando chaves (aproximação suficiente)
      let depth = 1;
      i += 2;
      while (i < src.length && depth > 0) {
        if (src[i] === "{") depth++;
        else if (src[i] === "}") depth--;
        i++;
      }
      raw += "\u0001"; // marcador de buraco dinâmico
      continue;
    }
    if (ch === quote) {
      return { value: unescapeLiteral(raw), end: i + 1, quote, dynamic };
    }
    if (quote !== "`" && ch === "\n") return null; // string quebrada: não é literal válido
    raw += ch;
    i++;
  }
  return null;
}

function lineOffsets(src) {
  const offs = [0];
  for (let i = 0; i < src.length; i++) if (src[i] === "\n") offs.push(i + 1);
  return offs;
}
function lineOf(offs, index) {
  let lo = 0, hi = offs.length - 1;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (offs[mid] <= index) lo = mid; else hi = mid - 1;
  }
  return lo + 1;
}

// ------------------------------------------------- mapa variável -> fonte
const READ_CALL =
  /\b(?:const|let|var)\s+([A-Za-z_$][\w$]*)\s*(?::[^=]+)?=\s*(?:await\s+)?(?:read\w*|load\w*)\s*\(\s*(?:resolve|join)?\s*\(?\s*(?:repoRoot|root|__dirname|process\.cwd\(\)\s*)?,?\s*(['"`])/g;

/**
 * Atribuições com posição: o mesmo nome (`mapper`, `source`, `content`) é
 * reutilizado em vários `it()` do mesmo arquivo apontando para fontes
 * diferentes. Vale a atribuição mais próxima ANTES da asserção.
 * Retorna [{ name, files:Set, index }] ordenado por posição.
 */
const ROOT_IDENTS = new Set(["ROOT", "root", "repoRoot", "__dirname", "REPO_ROOT"]);

/** Valor de constante de caminho declarada antes de `before`, ou null. */
function lookupPathConstant(constants, name, before) {
  if (ROOT_IDENTS.has(name)) return "";
  const c = [...constants].reverse().find((x) => x.name === name && x.index < before);
  return c ? c.value : null;
}

/**
 * Resolve expressão de caminho estática: literal, template só com
 * constantes, identificador de constante, alias e
 * (path.)?(join|resolve|normalize)(...) com segmentos estáticos.
 * Qualquer pedaço dinâmico/desconhecido devolve null — nunca chuta fonte.
 */
function resolvePathExpr(expr, constants, before) {
  const e = expr.trim().replace(/;$/, "").trim();
  if (!e) return null;
  if (e === "process.cwd()") return "";
  if (["'", '"', "`"].includes(e[0])) {
    if (e[0] === "`") {
      // template: partes estáticas + ${CONST} resolvível
      let out = "";
      let rest = e.slice(1);
      if (!rest.endsWith("`")) return null;
      rest = rest.slice(0, -1);
      const parts = rest.split(/\$\{([^}]*)\}/);
      for (let i = 0; i < parts.length; i++) {
        if (i % 2 === 0) out += parts[i];
        else {
          const name = parts[i].trim();
          if (!/^[A-Za-z_$][\w$]*$/.test(name)) return null;
          const v = lookupPathConstant(constants, name, before);
          if (v == null) return null;
          out += v;
        }
      }
      return out.replace(/^\.\//, "");
    }
    const lit = readStringLiteral(e, 0);
    if (!lit || lit.dynamic || lit.end !== e.length) return null;
    return lit.value.replace(/^\.\//, "");
  }
  if (/^[A-Za-z_$][\w$]*$/.test(e)) return lookupPathConstant(constants, e, before);
  const call = /^(?:path\s*\.\s*)?(join|resolve|normalize)\s*\(([\s\S]*)\)$/.exec(e);
  if (call) {
    const args = splitTopLevelArgs(call[2]);
    if (!args.length) return null;
    const segs = [];
    for (const arg of args) {
      const v = resolvePathExpr(arg, constants, before);
      if (v == null) return null;
      if (v) segs.push(v.replace(/^\/+|\/+$/g, ""));
    }
    return segs.join("/");
  }
  return null;
}

/**
 * Constantes de caminho do arquivo de teste, em ordem de declaração:
 * `const OWNER = path.normalize("src/...")`, `const SRC = join(ROOT,"src")`,
 * `const BASELINE = "2026....sql"`, alias de outra constante. Só entra
 * valor com cara de caminho (sem espaço/dois-pontos), para constante de
 * chave/evento não virar fonte por acidente.
 */
function collectPathConstants(src) {
  const constants = [];
  const declRe = /\b(?:const|let|var)\s+([A-Za-z_$][\w$]*)\s*(?::[^=;]+)?=\s*/g;
  for (const m of src.matchAll(declRe)) {
    const start = m.index + m[0].length;
    // RHS até o `;` em profundidade zero (chamada pode quebrar linhas)
    let depth = 0, end = -1;
    for (let i = start; i < Math.min(src.length, start + 800); i++) {
      const ch = src[i];
      if (["'", '"', "`"].includes(ch)) {
        const lit = readStringLiteral(src, i);
        if (lit) { i = lit.end - 1; continue; }
      }
      if ("([{".includes(ch)) depth++;
      else if (")]}".includes(ch)) { if (depth === 0) break; depth--; }
      else if (ch === ";" && depth === 0) { end = i; break; }
      else if (ch === "\n" && depth === 0 && i > start) {
        // sem `;` (ASI): só aceita RHS de uma linha já fechado
        end = i; break;
      }
    }
    if (end === -1) continue;
    const value = resolvePathExpr(src.slice(start, end), constants, m.index);
    if (value == null || value === "") continue;
    if (!/^[A-Za-z0-9_@.\/-]+$/.test(value)) continue;
    constants.push({ name: m[1], value, index: m.index });
  }
  return constants;
}

function collectAssignments(src) {
  const assignments = [];
  const constants = collectPathConstants(src);
  for (const m of src.matchAll(READ_CALL)) {
    const lit = readStringLiteral(src, m.index + m[0].length - 1);
    if (!lit || lit.dynamic) continue;
    assignments.push({ name: m[1], files: new Set([lit.value.replace(/^\.\//, "")]), index: m.index });
  }
  // Leitura via constante/join/readFileSync:
  //   const owner = fs.readFileSync(path.join(ROOT, OWNER), "utf8")
  //   const page = readFileSync(join(ROOT, "src/..."), "utf8")
  //   const migration = read(`supabase/migrations/${BASELINE}`)
  //   const edge = readFileSync(EDGE, "utf8")
  const readCallRe =
    /\b(?:const|let|var)\s+([A-Za-z_$][\w$]*)\s*(?::[^=]+)?=\s*(?:await\s+)?(?:fs\s*\.\s*)?(?:readFileSync|read\w*|load\w*)\s*\(/g;
  for (const m of src.matchAll(readCallRe)) {
    const open = m.index + m[0].length - 1;
    const close = closingParen(src, open);
    if (close === -1) continue;
    // Encadeado (readFileSync(...).split(...)) é sujeito transformado:
    // mapear para o arquivo inteiro gerava negative-hit falso (ex.: array
    // de linhas do .vercelignore afirmado contra o texto cru).
    // Declaracao nao resolvivel/transformada faz sombra (shadowAssignment)
    // sobre declaracao anterior do mesmo nome: nome reutilizado em outro
    // it()/loop (const source = read(page) dinamico depois de
    // const source = read(canonical)) nao pode herdar a fonte antiga —
    // isso gerava stale-real-or-mapping falso em guard verde
    // (error-boundary-ownership, supabase-edge-secrets-preflight).
    if (/^\s*\./.test(src.slice(close + 1, close + 40))) {
      assignments.push({ name: m[1], files: new Set(), index: m.index, shadowAssignment: true });
      continue;
    }
    const firstArg = splitTopLevelArgs(src.slice(open + 1, close))[0] ?? "";
    const file = resolvePathExpr(firstArg, constants, m.index);
    if (!file) {
      assignments.push({ name: m[1], files: new Set(), index: m.index, shadowAssignment: true });
      continue;
    }
    const dup = assignments.some(
      (a) => a.name === m[1] && a.index === m.index && a.files.has(file),
    );
    if (!dup) assignments.push({ name: m[1], files: new Set([file]), index: m.index });
  }
  // arrays de fontes: const sources = [a, b] / [read("x"), read("y")]
  const arrays = [];
  for (const m of src.matchAll(/\b(?:const|let|var)\s+([A-Za-z_$][\w$]*)\s*(?::[^=]+)?=\s*\[([\s\S]*?)\]\s*;/g)) {
    arrays.push({ name: m[1], body: m[2], index: m.index });
  }
  const resolveVars = (names, before) => {
    const files = new Set();
    for (const n of names) {
      const a = [...assignments].reverse().find((x) => x.name === n && x.index < before);
      if (a) for (const f of a.files) files.add(f);
    }
    return files;
  };
  // loops: for (const source of [a, b]) / for (const source of sources)
  for (const m of src.matchAll(/\bfor\s*\(\s*const\s+([A-Za-z_$][\w$]*)\s+of\s+(\[[^\]]+\]|[A-Za-z_$][\w$]*)/g)) {
    let files = new Set();
    if (m[2].startsWith("[")) {
      const vars = m[2].slice(1, -1).split(",").map((x) => x.trim()).filter((x) => /^[A-Za-z_$][\w$]*$/.test(x));
      files = resolveVars(vars, m.index);
      for (const rm of m[2].matchAll(/(?:read\w*|load\w*)\s*\(\s*(['"`])/g)) {
        const lit = readStringLiteral(m[2], rm.index + rm[0].length - 1);
        if (lit && !lit.dynamic) files.add(lit.value.replace(/^\.\//, ""));
      }
    } else {
      const arr = [...arrays].reverse().find((x) => x.name === m[2] && x.index < m.index);
      if (arr) {
        const vars = arr.body.split(",").map((x) => x.trim()).filter((x) => /^[A-Za-z_$][\w$]*$/.test(x));
        files = resolveVars(vars, m.index);
        for (const rm of arr.body.matchAll(/(?:read\w*|load\w*)\s*\(\s*(['"`])/g)) {
          const lit = readStringLiteral(arr.body, rm.index + rm[0].length - 1);
          if (lit && !lit.dynamic) files.add(lit.value.replace(/^\.\//, ""));
        }
      }
    }
    if (files.size) assignments.push({ name: m[1], files, index: m.index });
  }
  assignments.sort((a, b) => a.index - b.index);
  return assignments;
}

function resolveSubjectFiles(assignments, name, before) {
  if (!name) return [];
  const a = [...assignments].reverse().find((x) => x.name === name && x.index < before);
  return a ? [...a.files] : [];
}

// ------------------------------------------------- sujeito fatiado (slice)
/**
 * Sujeito fatiado: `expect(source.slice(a, b))` e a forma intermediária
 * `const block = source.slice(a, b); expect(block)` NÃO afirmam sobre o
 * arquivo inteiro. Mapear para a fonte completa gerava negative-hit falso
 * (literal proibido só fora do trecho) e escondia negative-bypass real
 * dentro do trecho. O scanner avalia o slice sobre o texto da fonte, com
 * a mesma semântica do JS, resolvendo limites que são:
 *   - inteiro literal (inclusive negativo);
 *   - variável de âncora `const a = source.indexOf("literal"[, from])`
 *     (ou lastIndexOf), reutilização de nome resolvida pela atribuição
 *     mais próxima antes da asserção, como nas fontes;
 *   - âncora inline `source.indexOf("literal"[, from])`;
 *   - variável ± inteiro, `source.length`.
 * Âncora não encontrada na fonte é stale da âncora (o guard reprova no
 * próprio assert de posição): classifica stale-real-or-mapping, nunca
 * avalia slice(-1, ...) como se fosse o trecho pretendido.
 * Limite não resolvível (chamada, propriedade, expressão composta) e
 * sujeito transformado qualquer (propriedade `policy.x.y`, split,
 * replace, concatenação) NUNCA mapeiam para o arquivo inteiro: caem em
 * unmapped — presença no arquivo todo não prova nada sobre o sujeito.
 */
function splitTopLevelArgs(src) {
  const args = [];
  let depth = 0, start = 0;
  for (let i = 0; i < src.length; i++) {
    const ch = src[i];
    if (["'", '"', "`"].includes(ch)) {
      const lit = readStringLiteral(src, i);
      if (lit) { i = lit.end - 1; continue; }
    }
    if ("([{".includes(ch)) depth++;
    else if (")]}".includes(ch)) depth--;
    else if (ch === "," && depth === 0) { args.push(src.slice(start, i)); start = i + 1; }
  }
  args.push(src.slice(start));
  return args.map((a) => a.trim()).filter((a) => a.length > 0);
}

/** Parseia `base.slice(a[, b])[.slice(...)]*` exato; null se não for isso. */
function parseSliceChain(expr) {
  const head = /^([A-Za-z_$][\w$]*)/.exec(expr);
  if (!head) return null;
  let rest = expr.slice(head[0].length).trim();
  const slices = [];
  while (rest.length) {
    const m = /^\.\s*slice\s*\(/.exec(rest);
    if (!m) return null;
    const open = m[0].length - 1;
    const close = closingParen(rest, open);
    if (close === -1) return null;
    const args = splitTopLevelArgs(rest.slice(open + 1, close));
    if (args.length > 2) return null;
    slices.push({ startExpr: args[0] ?? null, endExpr: args[1] ?? null });
    rest = rest.slice(close + 1).trim();
  }
  return slices.length ? { base: head[1], slices } : null;
}

/** Âncoras e slices intermediários, com posição (nome reutilizado entre it()). */
function collectSliceContext(src) {
  const anchors = [];
  const anchorRe =
    /\b(?:const|let|var)\s+([A-Za-z_$][\w$]*)\s*(?::[^=]+)?=\s*([A-Za-z_$][\w$]*)\s*\.\s*(indexOf|lastIndexOf)\s*\(/g;
  for (const m of src.matchAll(anchorRe)) {
    const open = m.index + m[0].length - 1;
    const close = closingParen(src, open);
    if (close === -1) continue;
    const args = splitTopLevelArgs(src.slice(open + 1, close));
    const first = args[0] ?? "";
    if (!["'", '"', "`"].includes(first[0])) continue;
    const lit = readStringLiteral(first, 0);
    if (!lit || lit.dynamic || lit.end !== first.length) continue;
    anchors.push({
      name: m[1], base: m[2], last: m[3] === "lastIndexOf",
      anchor: lit.value, fromExpr: args[1] ?? null, index: m.index,
    });
  }
  const sliceVars = [];
  const sliceVarRe =
    /\b(?:const|let|var)\s+([A-Za-z_$][\w$]*)\s*(?::[^=]+)?=\s*([A-Za-z_$][\w$]*(?:\s*\.\s*slice\s*\([^;]*?\)))\s*;/g;
  for (const m of src.matchAll(sliceVarRe)) {
    const parsed = parseSliceChain(m[2].trim());
    if (parsed) sliceVars.push({ name: m[1], ...parsed, index: m.index });
  }
  // variável via helper de trecho: const bloco = blockOf(source, "sig(")
  const helpers = collectSliceHelpers(src);
  const stringConsts = collectStringConstants(src);
  const helperVarRe =
    /\b(?:const|let|var)\s+([A-Za-z_$][\w$]*)\s*(?::[^=]+)?=\s*([A-Za-z_$][\w$]*)\s*\(/g;
  for (const m of src.matchAll(helperVarRe)) {
    if (!helpers.some((h) => h.name === m[2] && h.index < m.index)) continue;
    const open = m.index + m[0].length - 1;
    const close = closingParen(src, open);
    if (close === -1) continue;
    // encadeado (helper(...).split(...)) é transformado: não mapeia
    if (!/^\s*;/.test(src.slice(close + 1, close + 10))) continue;
    const argExprs = splitTopLevelArgs(src.slice(open + 1, close));
    const base = argExprs[0]?.trim();
    if (!/^[A-Za-z_$][\w$]*$/.test(base ?? "")) continue;
    const resolved = resolveHelperCall(helpers, stringConsts, m[2], argExprs, m.index);
    sliceVars.push({
      name: m[1], base, index: m.index,
      slices: [resolved
        ? { helperSlice: resolved, desc: `${m[2]}(...)` }
        : { unresolvedHelper: true, desc: `${m[2]}(...)` }],
    });
  }
  sliceVars.sort((a, b) => a.index - b.index);
  return { anchors, sliceVars, helpers, stringConsts };
}

// ------------------------------------------------- helper local de trecho
/**
 * Helper de trecho: função local cujo retorno é um slice da fonte entre
 * âncoras indexOf — forma que os guards de presença usam para afirmar só
 * sobre o bloco de uma função SQL (`blockOf`/`sliceFn`/`fnBlock`).
 * Reconhecimento é pela FORMA do corpo, não pelo nome:
 *   - expressão: `sql.slice(sql.indexOf(a), sql.indexOf(b, sql.indexOf(a)))`
 *   - delegação: `sliceFn(sql, \`FUNCTION ${sig}\`, "TO service_role;")`
 *   - bloco: `const s = sql.indexOf(a); const e = sql.indexOf(b, s);
 *             return sql.slice(s, e + 3);`
 * Âncora é expressão de string estática sobre os parâmetros (literal,
 * template com ${param}, parâmetro, concatenação). Chamada com âncora
 * dinâmica, helper desconhecido ou corpo fora dessas formas NÃO resolve:
 * o sujeito cai em unmapped, nunca no arquivo inteiro — mapear para a
 * fonte toda esconderia negative-bypass dentro do bloco e geraria
 * negative-hit falso com literal proibido só fora dele.
 */
function closingBrace(src, openIndex) {
  let depth = 0;
  for (let i = openIndex; i < src.length; i++) {
    const ch = src[i];
    if (["'", '"', "`"].includes(ch)) {
      const lit = readStringLiteral(src, i);
      if (lit) { i = lit.end - 1; continue; }
    }
    if (ch === "/" && src[i + 1] === "/") { const nl = src.indexOf("\n", i); i = nl === -1 ? src.length : nl; continue; }
    if (ch === "{") depth++;
    else if (ch === "}") { depth--; if (depth === 0) return i; }
  }
  return -1;
}

/** Constantes de string simples, para âncora passada por identificador. */
function collectStringConstants(src) {
  const consts = [];
  const re = /\b(?:const|let|var)\s+([A-Za-z_$][\w$]*)\s*(?::[^=;]+)?=\s*(['"`])/g;
  for (const m of src.matchAll(re)) {
    const lit = readStringLiteral(src, m.index + m[0].length - 1);
    if (!lit || lit.dynamic) continue;
    if (!/^\s*;/.test(src.slice(lit.end, lit.end + 10))) continue;
    consts.push({ name: m[1], value: lit.value, index: m.index });
  }
  return consts;
}

/** Expressão de string estática sobre env (param -> valor) ou constante. */
function evalStaticString(expr, env, stringConsts, before) {
  const e = (expr ?? "").trim();
  if (!e) return null;
  // concatenação de topo: a + b + ...
  const parts = [];
  let depth = 0, start = 0, hasPlus = false;
  for (let i = 0; i < e.length; i++) {
    const ch = e[i];
    if (["'", '"', "`"].includes(ch)) {
      const lit = readStringLiteral(e, i);
      if (lit) { i = lit.end - 1; continue; }
    }
    if ("([{".includes(ch)) depth++;
    else if (")]}".includes(ch)) depth--;
    else if (ch === "+" && depth === 0) { parts.push(e.slice(start, i)); start = i + 1; hasPlus = true; }
  }
  if (hasPlus) {
    parts.push(e.slice(start));
    const values = parts.map((p) => evalStaticString(p, env, stringConsts, before));
    return values.some((v) => v == null) ? null : values.join("");
  }
  if (["'", '"'].includes(e[0])) {
    const lit = readStringLiteral(e, 0);
    return lit && !lit.dynamic && lit.end === e.length ? lit.value : null;
  }
  if (e[0] === "`") {
    if (!e.endsWith("`") || e.length < 2) return null;
    const segs = e.slice(1, -1).split(/\$\{([^}]*)\}/);
    let out = "";
    for (let i = 0; i < segs.length; i++) {
      if (i % 2 === 0) out += unescapeLiteral(segs[i]);
      else {
        const v = evalStaticString(segs[i], env, stringConsts, before);
        if (v == null) return null;
        out += v;
      }
    }
    return out;
  }
  if (/^[A-Za-z_$][\w$]*$/.test(e)) {
    if (Object.hasOwn(env, e)) return env[e];
    const c = [...stringConsts].reverse().find((x) => x.name === e && x.index < before);
    return c ? c.value : null;
  }
  return null;
}

/** `P.indexOf(anchorExpr[, fromExpr])` exato; null se não for isso. */
function parseAnchorCall(expr, sourceParam) {
  const m = new RegExp(
    `^${sourceParam.replace(/\$/g, "\\$")}\\s*\\.\\s*(indexOf|lastIndexOf)\\s*\\(([\\s\\S]*)\\)$`,
  ).exec(expr.trim());
  if (!m) return null;
  const args = splitTopLevelArgs(m[2]);
  if (!args.length || args.length > 2) return null;
  return { anchorExpr: args[0], fromExpr: args[1] ?? null, last: m[1] === "lastIndexOf" };
}

/**
 * Descritor de slice por âncoras a partir de `P.slice(A[, B])`, onde A/B
 * são chamadas indexOf sobre P (B pode buscar a partir de A) ou B é
 * `variávelDeÂncora ± inteiro` no corpo em bloco.
 */
function parseAnchorSlice(expr, sourceParam, anchorVars = {}) {
  const m = new RegExp(
    `^${sourceParam.replace(/\$/g, "\\$")}\\s*\\.\\s*slice\\s*\\(([\\s\\S]*)\\)$`,
  ).exec(expr.trim());
  if (!m) return null;
  const args = splitTopLevelArgs(m[1]);
  if (!args.length || args.length > 2) return null;
  const bound = (arg) => {
    if (arg == null) return null;
    const call = parseAnchorCall(arg, sourceParam);
    if (call) return { ...call, offset: 0 };
    const varRef = /^([A-Za-z_$][\w$]*)\s*(?:([+-])\s*(\d+))?$/.exec(arg.trim());
    if (varRef && anchorVars[varRef[1]]) {
      return {
        ...anchorVars[varRef[1]],
        offset: varRef[2] ? (varRef[2] === "+" ? 1 : -1) * Number(varRef[3]) : 0,
      };
    }
    return undefined; // forma não reconhecida
  };
  const start = bound(args[0]);
  const end = args.length > 1 ? bound(args[1]) : null;
  if (start === undefined || end === undefined || !start) return null;
  // fim buscando a partir do início: fromExpr é a mesma âncora de início
  // (expressão) ou a variável de âncora inicial (bloco).
  let endFromStart = false;
  if (end?.fromExpr != null) {
    const fromCall = parseAnchorCall(end.fromExpr, sourceParam);
    if (fromCall && fromCall.anchorExpr === start.anchorExpr) endFromStart = true;
    else if (anchorVars[end.fromExpr.trim()]?.anchorExpr === start.anchorExpr) endFromStart = true;
    else return null; // from que não é o início: semântica fora do desenho
  }
  return {
    kind: "anchors",
    startExpr: start.anchorExpr, startLast: start.last,
    endExpr: end ? end.anchorExpr : null, endLast: end?.last ?? false,
    endOffset: end?.offset ?? 0, endFromStart,
  };
}

function parseHelperBody(params, body, isBlock) {
  const sourceParam = params[0];
  if (!sourceParam) return null;
  const text = body.trim().replace(/;$/, "").trim();
  if (!isBlock) {
    const sliced = parseAnchorSlice(text, sourceParam);
    if (sliced) return sliced;
    const delegate = /^([A-Za-z_$][\w$]*)\s*\(([\s\S]*)\)$/.exec(text);
    if (delegate) {
      const argExprs = splitTopLevelArgs(delegate[2]);
      if (argExprs[0]?.trim() === sourceParam) {
        return { kind: "delegate", callee: delegate[1], argExprs };
      }
    }
    return null;
  }
  // bloco: só declarações de âncora + return do slice, nada condicional.
  // Statements separados respeitando strings: a âncora "$$;" tem `;`
  // dentro do literal e quebraria um split ingênuo.
  const statements = [];
  let depth = 0, stmtStart = 0;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (["'", '"', "`"].includes(ch)) {
      const lit = readStringLiteral(text, i);
      if (lit) { i = lit.end - 1; continue; }
    }
    if ("([{".includes(ch)) depth++;
    else if (")]}".includes(ch)) depth--;
    else if (ch === ";" && depth === 0) {
      statements.push(text.slice(stmtStart, i).trim());
      stmtStart = i + 1;
    }
  }
  const tail = text.slice(stmtStart).trim();
  if (tail) statements.push(tail);
  const anchorVars = {};
  for (const stmt of statements.slice(0, -1)) {
    const decl = /^(?:const|let|var)\s+([A-Za-z_$][\w$]*)\s*(?::[^=]+)?=\s*([\s\S]+)$/.exec(stmt);
    const call = decl ? parseAnchorCall(decl[2], sourceParam) : null;
    if (!call) return null; // lógica extra: fora do desenho
    anchorVars[decl[1]] = call;
  }
  const ret = /^return\s+([\s\S]+)$/.exec(statements.at(-1) ?? "");
  if (!ret) return null;
  return parseAnchorSlice(ret[1], sourceParam, anchorVars);
}

function collectSliceHelpers(src) {
  const helpers = [];
  const addHelper = (name, paramsSrc, body, isBlock, index) => {
    const params = splitTopLevelArgs(paramsSrc).map((p) => {
      const id = /^([A-Za-z_$][\w$]*)/.exec(p.trim());
      return id ? id[1] : null;
    });
    if (!params.length || params.some((p) => !p)) return;
    const parsed = parseHelperBody(params, body, isBlock);
    if (parsed) helpers.push({ name, params, index, ...parsed });
  };
  const arrowRe =
    /\b(?:const|let|var)\s+([A-Za-z_$][\w$]*)\s*(?::[^=;]+)?=\s*\(\s*([^)]*)\)\s*(?::\s*[A-Za-z_$][\w$<>\[\]| ]*)?\s*=>\s*/g;
  for (const m of src.matchAll(arrowRe)) {
    const start = m.index + m[0].length;
    if (src[start] === "{") {
      const close = closingBrace(src, start);
      if (close !== -1) addHelper(m[1], m[2], src.slice(start + 1, close), true, m.index);
      continue;
    }
    // corpo-expressão até o `;` em profundidade zero
    let depth = 0, end = -1;
    for (let i = start; i < Math.min(src.length, start + 2000); i++) {
      const ch = src[i];
      if (["'", '"', "`"].includes(ch)) {
        const lit = readStringLiteral(src, i);
        if (lit) { i = lit.end - 1; continue; }
      }
      if ("([{".includes(ch)) depth++;
      else if (")]}".includes(ch)) { if (depth === 0) break; depth--; }
      else if (ch === ";" && depth === 0) { end = i; break; }
    }
    if (end !== -1) addHelper(m[1], m[2], src.slice(start, end), false, m.index);
  }
  const fnRe =
    /\bfunction\s+([A-Za-z_$][\w$]*)\s*\(\s*([^)]*)\)\s*(?::\s*[A-Za-z_$][\w$<>\[\]| ]*)?\s*\{/g;
  for (const m of src.matchAll(fnRe)) {
    const open = m.index + m[0].length - 1;
    const close = closingBrace(src, open);
    if (close !== -1) addHelper(m[1], m[2], src.slice(open + 1, close), true, m.index);
  }
  helpers.sort((a, b) => a.index - b.index);
  // Delegação só é helper de trecho se o callee também for: sem isso,
  // `const read = (p) => readFileSync(p, "utf8")` casaria como delegação
  // e `const source = read(page)` viraria trecho não resolvido, escondendo
  // a fonte que a leitura já mapeava.
  let kept = helpers;
  for (;;) {
    const next = kept.filter(
      (h) => h.kind !== "delegate"
        || kept.some((x) => x.name === h.callee && x.index < h.index),
    );
    if (next.length === kept.length) return next;
    kept = next;
  }
}

/**
 * Resolve chamada a helper de trecho para âncoras concretas.
 * Retorna {startAnchor, startLast, endAnchor, endLast, endOffset,
 * endFromStart} ou null (helper desconhecido / âncora dinâmica).
 */
function resolveHelperCall(helpers, stringConsts, name, argExprs, before, depth = 0) {
  if (depth > 4) return null;
  const helper = [...helpers].reverse().find((h) => h.name === name && h.index < before);
  if (!helper) return null;
  const env = {};
  for (let i = 1; i < helper.params.length; i++) {
    const value = evalStaticString(argExprs[i] ?? "", {}, stringConsts, before);
    if (value == null) return null;
    env[helper.params[i]] = value;
  }
  if (helper.kind === "delegate") {
    const calleeArgs = [argExprs[0]];
    for (const expr of helper.argExprs.slice(1)) {
      const value = evalStaticString(expr, env, stringConsts, before);
      if (value == null) return null;
      calleeArgs.push(JSON.stringify(value));
    }
    return resolveHelperCall(helpers, stringConsts, helper.callee, calleeArgs, helper.index, depth + 1);
  }
  const startAnchor = evalStaticString(helper.startExpr, env, stringConsts, before);
  const endAnchor = helper.endExpr == null
    ? null
    : evalStaticString(helper.endExpr, env, stringConsts, before);
  if (startAnchor == null || (helper.endExpr != null && endAnchor == null)) return null;
  return {
    startAnchor, startLast: helper.startLast,
    endAnchor, endLast: helper.endLast,
    endOffset: helper.endOffset, endFromStart: helper.endFromStart,
  };
}

const UNRESOLVED = { kind: "unresolved" };
function evalBound(expr, ctx, content, before, depth = 0) {
  if (expr == null) return { kind: "value", value: undefined };
  const e = expr.trim();
  if (/^-?\d+$/.test(e)) return { kind: "value", value: Number(e) };
  if (depth > 4) return UNRESOLVED;
  const arith = /^([A-Za-z_$][\w$]*)\s*([+-])\s*(\d+)$/.exec(e);
  if (arith) {
    const inner = evalBound(arith[1], ctx, content, before, depth + 1);
    if (inner.kind !== "value" || inner.value === undefined) return inner;
    return { kind: "value", value: inner.value + (arith[2] === "+" ? 1 : -1) * Number(arith[3]) };
  }
  if (/^[A-Za-z_$][\w$]*\.length$/.test(e)) return { kind: "value", value: content.length };
  const inline = /^([A-Za-z_$][\w$]*)\s*\.\s*(indexOf|lastIndexOf)\s*\(([\s\S]*)\)$/.exec(e);
  if (inline) {
    const args = splitTopLevelArgs(inline[3]);
    const first = args[0] ?? "";
    if (!["'", '"', "`"].includes(first[0])) return UNRESOLVED;
    const lit = readStringLiteral(first, 0);
    if (!lit || lit.dynamic) return UNRESOLVED;
    return evalAnchor(
      { anchor: lit.value, last: inline[2] === "lastIndexOf", fromExpr: args[1] ?? null },
      ctx, content, before, depth + 1,
    );
  }
  if (/^[A-Za-z_$][\w$]*$/.test(e)) {
    const a = [...ctx.anchors].reverse().find((x) => x.name === e && x.index < before);
    if (!a) return UNRESOLVED;
    return evalAnchor(a, ctx, content, before, depth + 1);
  }
  return UNRESOLVED;
}
function evalAnchor(a, ctx, content, before, depth) {
  let from;
  if (a.fromExpr != null) {
    const f = evalBound(a.fromExpr, ctx, content, before, depth + 1);
    if (f.kind !== "value") return f;
    from = f.value;
  }
  const pos = a.last ? content.lastIndexOf(a.anchor, from) : content.indexOf(a.anchor, from);
  if (pos === -1) return { kind: "anchor-missing", anchor: a.anchor };
  return { kind: "value", value: pos };
}

/** Aplica a cadeia de slices; {kind:"value",text} | anchor-missing | unresolved. */
function evalSliceChain(content, slices, ctx, before) {
  let text = content;
  for (const s of slices) {
    if (s.unresolvedHelper) return UNRESOLVED;
    if (s.helperSlice) {
      const h = s.helperSlice;
      const startPos = h.startLast
        ? text.lastIndexOf(h.startAnchor)
        : text.indexOf(h.startAnchor);
      if (startPos === -1) return { kind: "anchor-missing", anchor: h.startAnchor };
      let endPos;
      if (h.endAnchor != null) {
        let pos;
        if (h.endLast && h.endFromStart) {
          // lastIndexOf a partir do início: busca no trecho desde startPos
          const rel = text.slice(startPos).lastIndexOf(h.endAnchor);
          pos = rel === -1 ? -1 : startPos + rel;
        } else if (h.endLast) pos = text.lastIndexOf(h.endAnchor);
        else pos = text.indexOf(h.endAnchor, h.endFromStart ? startPos : 0);
        if (pos === -1) return { kind: "anchor-missing", anchor: h.endAnchor };
        endPos = pos + h.endOffset;
      }
      text = text.slice(startPos, endPos);
      continue;
    }
    const start = evalBound(s.startExpr, ctx, content, before);
    if (start.kind !== "value") return start;
    const end = evalBound(s.endExpr, ctx, content, before);
    if (end.kind !== "value") return end;
    text = text.slice(start.value, end.value);
  }
  return { kind: "value", text };
}

// ------------------------------------------------------- fragilidade
function fragileReasons(literal) {
  const reasons = [];
  if (/\(\s*["'`]/.test(literal)) reasons.push("call-quote"); // foo("bar" — formatador quebra aqui
  if (/\(\s*[{[]/.test(literal)) reasons.push("call-brace");
  if (/^import\s*\{/.test(literal) && literal.length > 40) reasons.push("import-brace");
  if (/<[A-Za-z][\w.]*\s+[\w-]+=(?:"|'|\{)/.test(literal) && literal.length > 40) reasons.push("jsx-props");
  if (literal.includes("\n")) reasons.push("multiline-template");
  const opens = (literal.match(/\(/g) ?? []).length;
  const closes = (literal.match(/\)/g) ?? []).length;
  if (opens !== closes) reasons.push("unbalanced-parens"); // fragmento de chamada
  if (literal.length >= 80) reasons.push("long");
  if (/\.\w+\(/.test(literal) && literal.length >= 40) reasons.push("chain-long");
  if (/\{\s*[\w"']+\s*:/.test(literal) && literal.length >= 60) reasons.push("object-long");
  return reasons;
}

const HIGH = new Set(["call-quote", "import-brace", "jsx-props", "multiline-template", "unbalanced-parens"]);
function severity(reasons) {
  if (reasons.some((r) => HIGH.has(r))) return "high";
  if (reasons.length) return "medium";
  return "none";
}

// ------------------------------------------------------- normalização
function normalize(text) {
  return text.replace(/\s+/g, "").replace(/['`]/g, '"');
}

// ------------------------------------------------------- extração
/** Índice do `)` que fecha o `(` em openIndex, respeitando strings/comentários. */
function closingParen(src, openIndex) {
  let depth = 0;
  for (let i = openIndex; i < src.length; i++) {
    const ch = src[i];
    if (["'", '"', "`"].includes(ch)) {
      const lit = readStringLiteral(src, i);
      if (lit) { i = lit.end - 1; continue; }
    }
    if (ch === "/" && src[i + 1] === "/") { const nl = src.indexOf("\n", i); i = nl === -1 ? src.length : nl; continue; }
    if (ch === "(") depth++;
    else if (ch === ")") { depth--; if (depth === 0) return i; }
  }
  return -1;
}

// ------------------------------------------- argumento resolvível (loop/const)
/**
 * Argumento de toContain que não é literal direto mas resolve estaticamente:
 * constante de string, variável de `for (const v of [...])` /
 * `[...].forEach((v) => ...)` sobre array de literais, concatenação e
 * template só com constantes. Sem expandir, o padrão banned-list escapava
 * de categoria acionável e do ratchet. Não resolvível (parâmetro, membro,
 * chamada, elemento dinâmico do array) segue contado como triagem.
 */
function skipWsComments(src, i) {
  for (;;) {
    while (i < src.length && /\s/.test(src[i])) i++;
    if (src[i] === "/" && src[i + 1] === "/") {
      const nl = src.indexOf("\n", i);
      i = nl === -1 ? src.length : nl + 1;
      continue;
    }
    if (src[i] === "/" && src[i + 1] === "*") {
      const end = src.indexOf("*/", i + 2);
      if (end === -1) return src.length;
      i = end + 2;
      continue;
    }
    return i;
  }
}

/** Cadeia `.not/.resolves/.rejects/.toContain(` tolerando comentários. */
function parseContainChain(src, pos) {
  let i = skipWsComments(src, pos);
  let negated = false;
  for (let seg = 0; seg < 4; seg++) {
    if (src[i] === "?") i = skipWsComments(src, i + 1);
    if (src[i] !== ".") return null;
    i = skipWsComments(src, i + 1);
    const ident = /^[A-Za-z_$][\w$]*/.exec(src.slice(i, i + 32));
    if (!ident) return null;
    const name = ident[0];
    i = skipWsComments(src, i + name.length);
    if (name === "not") { negated = true; continue; }
    if (name === "resolves" || name === "rejects") continue;
    if (name === "toContain") return src[i] === "(" ? { negated, argOpen: i } : null;
    return null;
  }
  return null;
}

function closingBracket(src, openIndex) {
  let depth = 0;
  for (let i = openIndex; i < src.length; i++) {
    const ch = src[i];
    if (["'", '"', "`"].includes(ch)) {
      const lit = readStringLiteral(src, i);
      if (lit) { i = lit.end - 1; continue; }
    }
    if (ch === "/" && src[i + 1] === "/") { const nl = src.indexOf("\n", i); i = nl === -1 ? src.length : nl; continue; }
    if (ch === "/" && src[i + 1] === "*") { const end = src.indexOf("*/", i + 2); i = end === -1 ? src.length : end + 1; continue; }
    if (ch === "[") depth++;
    else if (ch === "]") { depth--; if (depth === 0) return i; }
  }
  return -1;
}

/** Elementos string de um corpo de array; dinâmicos viram hasDynamic. */
function parseStringArrayBody(body, stringConsts, before) {
  const values = [];
  let hasDynamic = false;
  for (const el of splitTopLevelArgs(body)) {
    const v = evalStaticString(el, {}, stringConsts, before);
    if (v == null) hasDynamic = true;
    else values.push(v);
  }
  return values.length ? { values, hasDynamic } : null;
}

function collectArrayConstants(src, stringConsts) {
  const arrays = [];
  const declRe = /\b(?:const|let|var)\s+([A-Za-z_$][\w$]*)\s*(?::[^=;]+)?=\s*/g;
  for (const m of src.matchAll(declRe)) {
    const start = skipWsComments(src, m.index + m[0].length);
    if (src[start] !== "[") continue;
    const close = closingBracket(src, start);
    if (close === -1) continue;
    const parsed = parseStringArrayBody(src.slice(start + 1, close), stringConsts, m.index);
    if (parsed) arrays.push({ name: m[1], ...parsed, index: m.index });
  }
  return arrays;
}

function resolveArrayExpr(expr, arrayConsts, stringConsts, before) {
  const e = (expr ?? "").trim();
  if (/^[A-Za-z_$][\w$]*$/.test(e)) {
    const a = [...arrayConsts].reverse().find((x) => x.name === e && x.index < before);
    return a ? { values: a.values, hasDynamic: a.hasDynamic } : null;
  }
  if (e.startsWith("[") && closingBracket(e, 0) === e.length - 1) {
    return parseStringArrayBody(e.slice(1, -1), stringConsts, before);
  }
  return null;
}

/** Variáveis de loop/forEach sobre array de literais, com extensão do corpo. */
function collectLoopBindings(src, stringConsts, arrayConsts) {
  const bindings = [];
  for (const m of src.matchAll(/\bfor\s+(?:await\s*)?\(/g)) {
    const open = m.index + m[0].length - 1;
    const close = closingParen(src, open);
    if (close === -1) continue;
    const head = /^\s*(?:const|let|var)\s+([A-Za-z_$][\w$]*)\s+of\s+([\s\S]+)$/
      .exec(src.slice(open + 1, close));
    if (!head) continue;
    const arr = resolveArrayExpr(head[2], arrayConsts, stringConsts, m.index);
    if (!arr) continue;
    const bodyStart = skipWsComments(src, close + 1);
    let end;
    if (src[bodyStart] === "{") {
      const brace = closingBrace(src, bodyStart);
      end = brace === -1 ? src.length : brace;
    } else {
      const semi = src.indexOf(";", bodyStart);
      end = semi === -1 ? src.length : semi;
    }
    bindings.push({ name: head[1], ...arr, index: m.index, end });
  }
  for (const m of src.matchAll(/\.\s*(?:forEach|map)\s*\(/g)) {
    const open = m.index + m[0].length - 1;
    const close = closingParen(src, open);
    if (close === -1) continue;
    const inner = src.slice(open + 1, close);
    const param = /^\s*(?:async\s*)?\(?\s*([A-Za-z_$][\w$]*)\s*(?:,[^)]*)?\)?\s*=>/.exec(inner)
      ?? /^\s*function\s*\(\s*([A-Za-z_$][\w$]*)/.exec(inner);
    if (!param) continue;
    const before = src.slice(0, m.index).trimEnd();
    let arr = null;
    if (before.endsWith("]")) {
      // receptor é array literal: acha o `[` que casa varrendo para trás
      let depth = 0, openBracket = -1;
      for (let i = before.length - 1; i >= 0; i--) {
        if (before[i] === "]") depth++;
        else if (before[i] === "[") { depth--; if (depth === 0) { openBracket = i; break; } }
      }
      if (openBracket !== -1) {
        arr = parseStringArrayBody(before.slice(openBracket + 1, -1), stringConsts, m.index);
      }
    } else {
      const recv = /([A-Za-z_$][\w$]*)$/.exec(before);
      if (recv) arr = resolveArrayExpr(recv[1], arrayConsts, stringConsts, m.index);
    }
    if (arr) bindings.push({ name: param[1], ...arr, index: m.index, end: close });
  }
  bindings.sort((a, b) => a.index - b.index);
  return bindings;
}

/**
 * Literais reais do argumento, ou null se não resolvível (triagem).
 * Identificador: vale a declaração mais próxima — variável de loop cujo
 * corpo contém a asserção, ou constante de string anterior.
 */
function resolveArgLiterals(a, stringConsts, loopBindings) {
  if (a.literal != null && !a.dynamic) {
    return { values: [a.literal], hasDynamic: false, expanded: false };
  }
  const expr = (a.argExpr ?? "").trim();
  if (!expr) return null;
  if (/^[A-Za-z_$][\w$]*$/.test(expr)) {
    const loop = [...loopBindings].reverse()
      .find((x) => x.name === expr && x.index < a.index && a.index < x.end);
    const konst = [...stringConsts].reverse()
      .find((x) => x.name === expr && x.index < a.index);
    if (loop && (!konst || loop.index > konst.index)) {
      return { values: loop.values, hasDynamic: loop.hasDynamic, expanded: true };
    }
    if (konst) return { values: [konst.value], hasDynamic: false, expanded: true };
    return null;
  }
  const value = evalStaticString(expr, {}, stringConsts, a.index);
  return value == null ? null : { values: [value], hasDynamic: false, expanded: true };
}

function extractAssertions(src) {
  const out = [];
  const re = /\bexpect(?:\s*\.\s*(?:soft|poll))?\s*\(/g;
  let m;
  while ((m = re.exec(src))) {
    const open = m.index + m[0].length - 1;
    const close = closingParen(src, open);
    if (close === -1) continue;
    // primeiro argumento só: expect(sujeito, mensagem) e vírgula final
    const subjectSrc = splitTopLevelArgs(src.slice(open + 1, close))[0] ?? "";
    // cadeia após o expect(...): .not.toContain( tolerando comentários,
    // optional chain e .resolves/.rejects — comentário não esconde o sítio.
    const chain = parseContainChain(src, close + 1);
    if (!chain) continue;
    const negated = chain.negated;
    const argClose = closingParen(src, chain.argOpen);
    if (argClose === -1) continue;
    const argExpr = splitTopLevelArgs(src.slice(chain.argOpen + 1, argClose))[0] ?? "";
    const argStart = skipWsComments(src, chain.argOpen + 1);

    let subjectVar = null;
    let subjectFile = null;
    let subjectSlice = null;
    let subjectCall = null;
    let transformed = false;
    const readMatch = /^(?:read\w*|load\w*)\s*\(\s*(?:resolve|join)?\s*\(?\s*(?:repoRoot|root|__dirname)?,?\s*(['"`])/.exec(subjectSrc);
    if (readMatch) {
      const lit = readStringLiteral(subjectSrc, readMatch[0].length - 1);
      if (lit && !lit.dynamic) subjectFile = lit.value.replace(/^\.\//, "");
    } else if (/^[A-Za-z_$][\w$]*$/.test(subjectSrc)) {
      subjectVar = subjectSrc;
    } else {
      const sliced = parseSliceChain(subjectSrc);
      if (sliced) subjectSlice = sliced;
      else if (/^[A-Za-z_$][\w$]*\s*\([\s\S]*\)$/.test(subjectSrc)) {
        // chamada inline: pode ser helper de trecho (resolve no main) ou
        // qualquer outra função (transformado, não mapeia)
        const call = /^([A-Za-z_$][\w$]*)\s*\(([\s\S]*)\)$/.exec(subjectSrc);
        subjectCall = { helper: call[1], argExprs: splitTopLevelArgs(call[2]) };
        subjectVar = call[1];
        transformed = true; // até o main provar que é helper de trecho
      } else {
        // propriedade/chamada/concatenação: presença no arquivo inteiro não
        // prova nada sobre este sujeito — nunca mapear para a fonte toda.
        transformed = true;
        const varMatch = /^([A-Za-z_$][\w$]*)/.exec(subjectSrc);
        if (varMatch) subjectVar = varMatch[1];
      }
    }

    const ch = src[argStart];
    const lit = ["'", '"', "`"].includes(ch) ? readStringLiteral(src, argStart) : null;
    // Literal direto só se for o argumento inteiro: `'a' + 'b'` e template
    // com constante resolvem depois, via argExpr, nunca pela primeira parte.
    const afterLit = lit ? skipWsComments(src, lit.end) : -1;
    if (lit && (src[afterLit] === ")" || src[afterLit] === ",")) {
      out.push({
        index: m.index, negated, subjectVar, subjectFile, subjectSlice, subjectCall, transformed,
        literal: lit.value, dynamic: lit.dynamic, nonLiteral: false, argExpr,
      });
    } else {
      out.push({
        index: m.index, negated, subjectVar, subjectFile, subjectSlice, subjectCall, transformed,
        literal: null, dynamic: Boolean(lit?.dynamic), nonLiteral: true, argExpr,
      });
    }
  }
  return out;
}

// ------------------------------------------------------- walk
const TEST_FILE = /\.(?:test|spec)\.(?:tsx?|mts|cts|jsx?|mjs|cjs)$/;
const CONTRACT_FILE = /contract/i;

function walk(dir, acc = [], contractOnly = false) {
  // Escopo inexistente não é verde: diretório renomeado/typo reprova alto.
  if (!existsSync(dir) || !statSync(dir).isDirectory()) {
    throw new Error(`diretório de escopo inexistente: ${dir}`);
  }
  for (const name of readdirSync(dir).sort()) {
    const full = join(dir, name);
    const st = statSync(full);
    if (st.isDirectory()) walk(full, acc, contractOnly);
    else if (TEST_FILE.test(name) && (!contractOnly || CONTRACT_FILE.test(name))) acc.push(full);
  }
  return acc;
}

// ------------------------------------------------------- main
function main() {
  const args = parseArgs(process.argv);
  if (args.help) {
    console.log("uso: node validate-guard-literals.mjs --root <repo> [--dirs a,b,c] [--contract-dirs src] [--json out] [--md out] [--fail-on cat,cat] [--baseline file]");
    return 0;
  }
  const sourceCache = new Map();
  const readSource = (rel) => {
    if (!sourceCache.has(rel)) {
      // helpers como readFunctionSource("send-email") / readMigration("x.sql")
      // passam slug/nome; tenta os destinos canônicos antes de declarar missing
      const candidates = [rel];
      if (!rel.includes("/")) candidates.push(`supabase/functions/${rel}/index.ts`, `supabase/migrations/${rel}`);
      const found = candidates.find((c) => existsSync(join(args.root, c)));
      const full = join(args.root, found ?? rel);
      if (!found) sourceCache.set(rel, { kind: "missing" });
      else if (!statSync(full).isFile()) sourceCache.set(rel, { kind: "directory" });
      else {
        const content = readFileSync(full, "utf8");
        sourceCache.set(rel, { kind: "file", content, normalized: normalize(content) });
      }
    }
    return sourceCache.get(rel);
  };

  const findings = [];
  const totals = {
    files: 0, assertions: 0, literal: 0, nonLiteral: 0, dynamic: 0,
    mapped: 0, unmapped: 0, fragileHigh: 0, fragileMedium: 0,
    sliced: 0, helperSliced: 0, transformedSubject: 0, expandedArg: 0,
  };
  const byCategory = {};

  const scanFiles = [
    ...args.dirs.flatMap((dir) => walk(join(args.root, dir))),
    ...args.contractDirs.flatMap((dir) => walk(join(args.root, dir), [], true)),
  ];
  for (const file of [...new Set(scanFiles)]) {
    {
      totals.files++;
      const src = readFileSync(file, "utf8");
      const assignments = collectAssignments(src);
      const sliceCtx = collectSliceContext(src);
      const arrayConsts = collectArrayConstants(src, sliceCtx.stringConsts);
      const loopBindings = collectLoopBindings(src, sliceCtx.stringConsts, arrayConsts);
      // Expande argumento resolvível (loop/const/concat/template) para os
      // literais reais; não resolvível segue contado como triagem.
      const expandedAssertions = [];
      for (const a of extractAssertions(src)) {
        const resolved = resolveArgLiterals(a, sliceCtx.stringConsts, loopBindings);
        if (!resolved) { expandedAssertions.push(a); continue; }
        if (resolved.hasDynamic) totals.nonLiteral++;
        if (resolved.expanded) totals.expandedArg += resolved.values.length;
        for (const value of resolved.values) {
          expandedAssertions.push({ ...a, literal: value, dynamic: false, nonLiteral: false });
        }
      }
      const offs = lineOffsets(src);
      const relTest = relative(args.root, file);
      for (const a of expandedAssertions) {
        totals.assertions++;
        if (a.nonLiteral) { totals.nonLiteral++; continue; }
        totals.literal++;
        if (a.dynamic) { totals.dynamic++; continue; }
        const reasons = fragileReasons(a.literal);
        const sev = severity(reasons);
        if (sev === "high") totals.fragileHigh++;
        else if (sev === "medium") totals.fragileMedium++;

        // resolução do sujeito: arquivo inteiro, trecho fatiado ou nada.
        // Transformado nunca resolve para a fonte completa.
        let files = [];
        let slices = null;
        if (a.subjectFile) files = [a.subjectFile];
        else if (a.subjectSlice) {
          files = resolveSubjectFiles(assignments, a.subjectSlice.base, a.index);
          slices = a.subjectSlice.slices;
        } else if (a.subjectCall) {
          const base = a.subjectCall.argExprs[0]?.trim();
          const resolved = /^[A-Za-z_$][\w$]*$/.test(base ?? "")
            ? resolveHelperCall(sliceCtx.helpers, sliceCtx.stringConsts, a.subjectCall.helper, a.subjectCall.argExprs, a.index)
            : null;
          if (resolved) {
            files = resolveSubjectFiles(assignments, base, a.index);
            slices = [{ helperSlice: resolved, desc: `${a.subjectCall.helper}(...)` }];
          } else if (sliceCtx.helpers.some((h) => h.name === a.subjectCall.helper && h.index < a.index)) {
            // helper de trecho conhecido, âncora dinâmica: unmapped declarado
            files = resolveSubjectFiles(assignments, base, a.index);
            slices = [{ unresolvedHelper: true, desc: `${a.subjectCall.helper}(...)` }];
          } else {
            totals.transformedSubject++;
          }
        } else if (a.transformed) {
          totals.transformedSubject++;
        } else if (a.subjectVar) {
          const readAssign = [...assignments].reverse()
            .find((x) => x.name === a.subjectVar && x.index < a.index);
          const sliceVar = [...sliceCtx.sliceVars].reverse()
            .find((x) => x.name === a.subjectVar && x.index < a.index);
          if (sliceVar && (!readAssign || sliceVar.index > readAssign.index)) {
            files = resolveSubjectFiles(assignments, sliceVar.base, a.index);
            slices = sliceVar.slices;
          } else if (readAssign) files = [...readAssign.files];
        }
        const sliceDesc = slices
          ? slices.map((x) => x.desc ?? `slice(${x.startExpr ?? ""}${x.endExpr ? `, ${x.endExpr}` : ""})`).join(".")
          : null;
        if (!files.length) {
          totals.unmapped++;
          if (sev !== "none") {
            findings.push({
              category: "unmapped-fragile", severity: sev,
              reasons: a.transformed ? [...reasons, "subject-transformed"] : reasons,
              test: relTest, line: lineOf(offs, a.index), negated: a.negated,
              subject: a.subjectVar, subjectSlice: sliceDesc, sources: [], literal: a.literal,
            });
            byCategory["unmapped-fragile"] = (byCategory["unmapped-fragile"] ?? 0) + 1;
          }
          continue;
        }
        // presença por fonte mapeada, sobre o trecho quando fatiado
        const presence = files.map((f) => {
          const entry = readSource(f);
          if (entry.kind !== "file") return { file: f, missing: entry.kind === "missing", directory: entry.kind === "directory", verbatim: false, normalized: false };
          let text = entry.content;
          if (slices) {
            const evaluated = evalSliceChain(entry.content, slices, sliceCtx, a.index);
            if (evaluated.kind === "unresolved") {
              return { file: f, missing: false, directory: false, unresolvedSlice: true, verbatim: false, normalized: false };
            }
            if (evaluated.kind === "anchor-missing") {
              return { file: f, missing: false, directory: false, anchorMissing: evaluated.anchor, verbatim: false, normalized: false };
            }
            text = evaluated.text;
          }
          return {
            file: f, missing: false, directory: false,
            verbatim: text.includes(a.literal),
            normalized: normalize(text).includes(normalize(a.literal)),
          };
        });
        if (presence.some((p) => p.unresolvedSlice)) {
          // limite não resolvível: não afirmar nada sobre o arquivo inteiro
          totals.unmapped++;
          if (sev !== "none") {
            findings.push({
              category: "unmapped-fragile", severity: sev,
              reasons: [...reasons, "subject-slice-unresolved"],
              test: relTest, line: lineOf(offs, a.index), negated: a.negated,
              subject: a.subjectVar, subjectSlice: sliceDesc, sources: presence, literal: a.literal,
            });
            byCategory["unmapped-fragile"] = (byCategory["unmapped-fragile"] ?? 0) + 1;
          }
          continue;
        }
        totals.mapped++;
        if (slices) totals.sliced++;
        if (slices?.some((x) => x.helperSlice)) totals.helperSliced++;
        const anyVerbatim = presence.some((p) => p.verbatim);
        const allVerbatim = presence.every((p) => p.verbatim);
        const anyNormalized = presence.some((p) => p.normalized);
        const anyMissing = presence.some((p) => p.missing);
        const allDirectory = presence.every((p) => p.directory);

        const anyAnchorMissing = presence.some((p) => p.anchorMissing);
        let category = null;
        if (allDirectory) category = sev !== "none" ? "unmapped-fragile" : null;
        else if (anyMissing) category = "source-missing";
        else if (anyAnchorMissing) category = "stale-real-or-mapping"; // âncora do slice sumiu
        else if (!a.negated && !allVerbatim && anyNormalized) category = "stale-formatting";
        else if (!a.negated && !anyVerbatim && !anyNormalized) category = "stale-real-or-mapping";
        else if (a.negated && anyVerbatim) category = "negative-hit";
        else if (a.negated && !anyVerbatim && anyNormalized) category = "negative-bypass";
        else if (sev !== "none") category = "fragile-passing";

        if (category) {
          byCategory[category] = (byCategory[category] ?? 0) + 1;
          findings.push({
            category, severity: sev, reasons,
            test: relTest, line: lineOf(offs, a.index), negated: a.negated,
            subject: a.subjectVar, subjectSlice: sliceDesc, sources: presence, literal: a.literal,
          });
        }
      }
    }
  }

  const order = ["negative-bypass", "stale-formatting", "negative-hit", "source-missing", "stale-real-or-mapping", "fragile-passing", "unmapped-fragile"];
  findings.sort((x, y) => order.indexOf(x.category) - order.indexOf(y.category) || x.test.localeCompare(y.test) || x.line - y.line);

  // Escopo vazio (dirs existentes mas sem guard/asserção) não é verde.
  if (totals.files === 0) throw new Error("escopo vazio: nenhum arquivo de teste escaneado");
  if (totals.assertions === 0) throw new Error("escopo vazio: nenhuma asserção toContain escaneada");
  const report = { root: args.root, dirs: args.dirs, contractDirs: args.contractDirs, totals, byCategory, findings };
  if (args.json) writeFileSync(args.json, JSON.stringify(report, null, 2) + "\n");

  const md = renderMd(report, args.top);
  if (args.md) writeFileSync(args.md, md);
  console.log(md);

  const failed = args.failOn.filter((c) => (byCategory[c] ?? 0) > 0);
  if (failed.length) {
    console.error(`fail-on: ${failed.map((c) => `${c}=${byCategory[c]}`).join(", ")}`);
  }
  const exceeded = [];
  const slack = [];
  if (args.baseline) {
    const baseline = JSON.parse(readFileSync(args.baseline, "utf8"));
    if (!baseline || typeof baseline !== "object" || Array.isArray(baseline)) {
      throw new Error("baseline inválido: deve ser objeto JSON");
    }
    // Chave desconhecida reprova: categoria acionável não ganha teto
    // escondido no baseline (ex.: negativeBypass) nem typo passa calado.
    const allowedBaselineKeys = new Set([
      "fragileHigh", "fragileMedium", "fragilePassing", "unmappedFragile", "note",
    ]);
    for (const key of Object.keys(baseline)) {
      if (!allowedBaselineKeys.has(key)) {
        throw new Error(`baseline inválido: chave desconhecida ${key}`);
      }
    }
    const ceilings = {
      fragileHigh: totals.fragileHigh,
      fragileMedium: totals.fragileMedium,
      fragilePassing: byCategory["fragile-passing"] ?? 0,
      unmappedFragile: byCategory["unmapped-fragile"] ?? 0,
    };
    for (const [key, actual] of Object.entries(ceilings)) {
      const ceiling = baseline[key];
      if (!Number.isInteger(ceiling) || ceiling < 0) {
        throw new Error(`baseline inválido: ${key} deve ser inteiro >= 0`);
      }
      if (actual > ceiling) exceeded.push(`${key}=${actual} > baseline ${ceiling}`);
      // Folga reprova igual: teto acima do estoque medido deixaria o
      // estoque voltar a crescer até o teto antigo sem reprovar. Quem
      // melhora baixa o baseline no mesmo PR (ratchet se aperta sozinho).
      if (actual < ceiling) slack.push(`${key}=${actual} < baseline ${ceiling}`);
    }
    if (exceeded.length) {
      console.error(`baseline excedido: ${exceeded.join(", ")}`);
      console.error("Reescreva o literal frágil novo (regex com \\s* entre tokens) ou justifique e atualize o baseline no mesmo PR.");
    }
    if (slack.length) {
      console.error(`baseline com folga: ${slack.join(", ")}`);
      console.error("Estoque abaixo do teto: baixe o baseline para o valor medido no mesmo PR, senão a folga vira permissão para regredir.");
    }
  }
  return failed.length || exceeded.length || slack.length ? 2 : 0;
}

function renderMd(report, top) {
  const t = report.totals;
  const lines = [
    "# Scanner de literais frágeis em guards",
    "",
    `- Arquivos de teste: ${t.files}`,
    `- Asserções toContain: ${t.assertions} (literal ${t.literal}, não-literal ${t.nonLiteral}, template dinâmico ${t.dynamic}, expandidos de loop/const/concat ${t.expandedArg ?? 0})`,
    `- Com fonte mapeada: ${t.mapped} · sem mapeamento: ${t.unmapped}`,
    `- Sujeito fatiado avaliado no trecho: ${t.sliced ?? 0} (via helper de trecho: ${t.helperSliced ?? 0}) · sujeito transformado sem mapear: ${t.transformedSubject ?? 0}`,
    `- Literais frágeis: high ${t.fragileHigh} · medium ${t.fragileMedium}`,
    "",
    "## Categorias",
    "",
    "| Categoria | Qtd | Significado |",
    "|---|---:|---|",
  ];
  const meaning = {
    "negative-bypass": "not.toContain que o formatador já contornou — proibição ineficaz, guard verde",
    "stale-formatting": "positivo ausente verbatim, presente normalizado — vermelho falso de formatação",
    "negative-hit": "not.toContain presente verbatim no sujeito (trecho, se fatiado) — guard vermelho (regressão ou proibição stale)",
    "source-missing": "arquivo-fonte mapeado não existe",
    "stale-real-or-mapping": "ausente verbatim e normalizado, ou âncora do slice ausente — stale real ou mapeamento errado, triagem manual",
    "fragile-passing": "passa hoje, quebra se o formatador refluir a fonte — candidato a ratchet",
    "unmapped-fragile": "frágil sem fonte mapeável pelo scanner — triagem manual",
  };
  for (const [cat, n] of Object.entries(report.byCategory).sort((a, b) => b[1] - a[1])) {
    lines.push(`| ${cat} | ${n} | ${meaning[cat] ?? ""} |`);
  }
  for (const cat of ["negative-bypass", "stale-formatting", "negative-hit", "source-missing"]) {
    const items = report.findings.filter((f) => f.category === cat);
    if (!items.length) continue;
    lines.push("", `## ${cat} (primeiros ${Math.min(top, items.length)} de ${items.length})`, "");
    for (const f of items.slice(0, top)) {
      const srcs = f.sources.map((s) => s.file).join(", ");
      lines.push(`- \`${f.test}:${f.line}\`${f.negated ? " (not)" : ""} → \`${srcs}\` — \`${f.literal.slice(0, 110).replace(/`/g, "'")}\``);
    }
  }
  lines.push(
    "",
    "Correção recomendada por sítio: trocar o literal por regex com `\\s*` entre tokens",
    "(ex.: `/rpc\\(\\s*\"nome\"\\s*,/`) mantendo âncoras, e trava negativa quando houver",
    "primitiva proibida. Nunca afrouxar: se a regex passar a casar o que o literal",
    "reprovava, é regressão do guard.",
    "",
  );
  return lines.join("\n");
}

try {
  process.exit(main());
} catch (err) {
  console.error(String(err?.message ?? err));
  process.exit(1);
}
