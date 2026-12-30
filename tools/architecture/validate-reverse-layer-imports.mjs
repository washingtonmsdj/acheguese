#!/usr/bin/env node

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

// Gate fail-closed de dependência runtime reversa entre camadas
// (app > modules > core/shared/integrations). A grafia do specifier não
// pode decidir o veredito: alias/relativo, require/import()/vi.mock,
// template/concatenação/variável literal, escapes, backslash, segmentos
// ./.., query/hash, caixa da camada, .mts/.cts e symlink são todos
// normalizados para a mesma forma canônica antes da decisão. Relativo é
// resolvido lexicalmente mesmo se o alvo ainda não existe no disco.

const CODE_FILE_RE = /\.(?:ts|tsx|js|jsx|mts|cts|mjs|cjs)$/i;
const LAYERS = ["app", "modules", "core", "shared", "integrations"];

const FORBIDDEN_RUNTIME_TARGETS = {
  app: new Set(),
  modules: new Set(["app"]),
  core: new Set(["app", "modules"]),
  shared: new Set(["app", "modules", "core", "integrations"]),
  integrations: new Set(["app", "modules", "core"]),
};

const ALLOWED_REVERSE_RUNTIME_IMPORT_EXCEPTIONS = [
  {
    sourceLayer: "core",
    targetLayer: "app",
    specifiers: new Set(["@/app/config/launchScope", "@/app/config/modules"]),
  },
  {
    sourceLayer: "modules",
    targetLayer: "app",
    specifiers: new Set(["@/app/config/launchScope"]),
  },
];

function normalize(value) {
  return value.replace(/\\/g, "/");
}

// ---------------------------------------------------------------------------
// Máscara de comentários e regex literais, preservando strings/templates e
// o comprimento do fonte. Sem isto, um regex contendo // ou /* comentava o
// resto do arquivo e escondia imports reais; aspas dentro de template ${}
// ou texto JSX também corrompiam o estado.
// ---------------------------------------------------------------------------

const REGEX_ALLOWED_AFTER_KEYWORD = new Set([
  "return", "typeof", "case", "in", "of", "new", "delete", "void",
  "instanceof", "do", "else", "yield", "await", "throw",
]);

function maskCommentsAndRegex(source) {
  const out = source.split("");
  const blank = (index) => {
    if (out[index] !== "\n") out[index] = " ";
  };
  // Pilha de contextos: {kind:"template"} ou {kind:"expr", depth} para ${}.
  const stack = [];
  let state = "code"; // code | line | block | sq | dq | template
  let regexAllowed = true;
  let index = 0;

  while (index < source.length) {
    const current = source[index];
    const next = source[index + 1];

    if (state === "line") {
      if (current === "\n") state = "code";
      else blank(index);
      index += 1;
      continue;
    }
    if (state === "block") {
      blank(index);
      if (current === "*" && next === "/") {
        blank(index + 1);
        index += 2;
        state = "code";
      } else {
        index += 1;
      }
      continue;
    }
    if (state === "sq" || state === "dq") {
      const quote = state === "sq" ? "'" : '"';
      if (current === "\\") {
        index += 2;
        continue;
      }
      // String ' ou " não atravessa linha: aspa sem fecho é texto JSX
      // (ex.: don't), não início de string que engole o resto do arquivo.
      if (current === quote || current === "\n") {
        state = "code";
        regexAllowed = false;
      }
      index += 1;
      continue;
    }
    if (state === "template") {
      if (current === "\\") {
        index += 2;
        continue;
      }
      if (current === "`") {
        state = "code";
        regexAllowed = false;
        index += 1;
        continue;
      }
      if (current === "$" && next === "{") {
        stack.push({ kind: "expr", depth: 0 });
        state = "code";
        regexAllowed = true;
        index += 2;
        continue;
      }
      index += 1;
      continue;
    }

    // state === "code"
    if (current === "/" && next === "/") {
      blank(index);
      blank(index + 1);
      state = "line";
      index += 2;
      continue;
    }
    if (current === "/" && next === "*") {
      blank(index);
      blank(index + 1);
      state = "block";
      index += 2;
      continue;
    }
    if (current === "'" || current === '"') {
      state = current === "'" ? "sq" : "dq";
      index += 1;
      continue;
    }
    if (current === "`") {
      state = "template";
      index += 1;
      continue;
    }
    if (current === "/" && regexAllowed && next !== undefined && next !== "\n") {
      // Regex literal: mascara até o / de fecho fora de classe [...].
      let cursor = index + 1;
      let inClass = false;
      let closed = false;
      while (cursor < source.length) {
        const char = source[cursor];
        if (char === "\\") {
          cursor += 2;
          continue;
        }
        if (char === "\n") break;
        if (char === "[") inClass = true;
        else if (char === "]") inClass = false;
        else if (char === "/" && !inClass) {
          closed = true;
          break;
        }
        cursor += 1;
      }
      if (closed) {
        for (let i = index; i <= cursor; i += 1) blank(i);
        index = cursor + 1;
        while (index < source.length && /[a-z]/i.test(source[index])) {
          blank(index);
          index += 1;
        }
        regexAllowed = false;
        continue;
      }
      // Sem fecho na linha: é divisão, segue como código.
    }
    if (current === "{" && stack.length > 0 && stack[stack.length - 1].kind === "expr") {
      stack[stack.length - 1].depth += 1;
      regexAllowed = true;
      index += 1;
      continue;
    }
    if (current === "}" && stack.length > 0 && stack[stack.length - 1].kind === "expr") {
      if (stack[stack.length - 1].depth === 0) {
        stack.pop();
        state = "template";
      } else {
        stack[stack.length - 1].depth -= 1;
        regexAllowed = false;
      }
      index += 1;
      continue;
    }
    if (/[A-Za-z_$]/.test(current)) {
      let cursor = index;
      while (cursor < source.length && /[A-Za-z0-9_$]/.test(source[cursor])) cursor += 1;
      const word = source.slice(index, cursor);
      regexAllowed = REGEX_ALLOWED_AFTER_KEYWORD.has(word);
      index = cursor;
      continue;
    }
    if (/[0-9]/.test(current)) {
      regexAllowed = false;
      index += 1;
      continue;
    }
    if (!/\s/.test(current)) {
      regexAllowed = !(")]}".includes(current) || current === "}");
      if (current === ")" || current === "]") regexAllowed = false;
      else if (current === "}") regexAllowed = true;
      else regexAllowed = true;
    }
    index += 1;
  }

  return out.join("");
}

// ---------------------------------------------------------------------------
// Avaliação de expressões literais (string/template/concat/variável/objeto)
// ---------------------------------------------------------------------------

function decodeEscapes(raw) {
  return raw.replace(
    /\\(?:u\{([0-9a-fA-F]+)\}|u([0-9a-fA-F]{4})|x([0-9a-fA-F]{2})|(\r\n|\n|\r)|(.))/gs,
    (match, braced, uni, hex, continuation, other) => {
      if (braced) return String.fromCodePoint(Number.parseInt(braced, 16));
      if (uni) return String.fromCharCode(Number.parseInt(uni, 16));
      if (hex) return String.fromCharCode(Number.parseInt(hex, 16));
      if (continuation) return "";
      const simple = { n: "\n", t: "\t", r: "\r", b: "\b", f: "\f", v: "\v", 0: "\0" };
      return simple[other] ?? other;
    },
  );
}

// Lê um literal string/template a partir de `start`; devolve {raw, end}
// onde raw é o conteúdo interno (templates mantêm os ${...}).
function readLiteral(source, start) {
  const quote = source[start];
  if (quote !== "'" && quote !== '"' && quote !== "`") return null;
  let index = start + 1;
  while (index < source.length) {
    const current = source[index];
    if (current === "\\") {
      index += 2;
      continue;
    }
    if (quote === "`" && current === "$" && source[index + 1] === "{") {
      let depth = 1;
      index += 2;
      while (index < source.length && depth > 0) {
        if (source[index] === "{") depth += 1;
        else if (source[index] === "}") depth -= 1;
        index += 1;
      }
      continue;
    }
    if (current === quote) {
      return { raw: source.slice(start + 1, index), end: index + 1, template: quote === "`" };
    }
    if (quote !== "`" && current === "\n") return null;
    index += 1;
  }
  return null;
}

function splitTopLevel(text, separator) {
  const parts = [];
  let depth = 0;
  let start = 0;
  let index = 0;
  while (index < text.length) {
    const current = text[index];
    if (current === "'" || current === '"' || current === "`") {
      const literal = readLiteral(text, index);
      index = literal ? literal.end : index + 1;
      continue;
    }
    if ("([{".includes(current)) depth += 1;
    else if (")]}".includes(current)) depth -= 1;
    else if (current === separator && depth === 0) {
      parts.push(text.slice(start, index));
      start = index + 1;
    }
    index += 1;
  }
  parts.push(text.slice(start));
  return parts;
}

function stripOuterParens(text) {
  let value = text.trim();
  while (value.startsWith("(") && value.endsWith(")")) {
    let depth = 0;
    let wraps = true;
    for (let index = 0; index < value.length; index += 1) {
      const current = value[index];
      if (current === "'" || current === '"' || current === "`") {
        const literal = readLiteral(value, index);
        index = (literal ? literal.end : index + 1) - 1;
        continue;
      }
      if (current === "(") depth += 1;
      else if (current === ")") {
        depth -= 1;
        if (depth === 0 && index < value.length - 1) {
          wraps = false;
          break;
        }
      }
    }
    if (!wraps) break;
    value = value.slice(1, -1).trim();
  }
  return value;
}

function evaluateLiteralExpression(text, bindings, depth = 0) {
  if (depth > 8 || text === undefined) return null;
  let value = stripOuterParens(String(text));
  // Casts TS não mudam o valor runtime.
  value = value.replace(/\s+(?:as\s+[\w$.<>[\]|& ]+|satisfies\s+[\w$.<>[\]|& ]+)$/, "").trim();
  value = value.replace(/!$/, "").trim();
  value = stripOuterParens(value);

  const concatParts = splitTopLevel(value, "+");
  if (concatParts.length > 1) {
    let result = "";
    for (const part of concatParts) {
      const evaluated = evaluateLiteralExpression(part, bindings, depth + 1);
      if (evaluated === null) return null;
      result += evaluated;
    }
    return result;
  }

  const first = value[0];
  if (first === "'" || first === '"' || first === "`") {
    const literal = readLiteral(value, 0);
    if (!literal || value.slice(literal.end).trim() !== "") return null;
    if (!literal.template) return decodeEscapes(literal.raw);
    let result = "";
    let rest = literal.raw;
    for (;;) {
      const marker = rest.indexOf("${");
      if (marker === -1) {
        result += decodeEscapes(rest);
        return result;
      }
      result += decodeEscapes(rest.slice(0, marker));
      let braceDepth = 1;
      let cursor = marker + 2;
      while (cursor < rest.length && braceDepth > 0) {
        if (rest[cursor] === "{") braceDepth += 1;
        else if (rest[cursor] === "}") braceDepth -= 1;
        cursor += 1;
      }
      if (braceDepth !== 0) return null;
      const evaluated = evaluateLiteralExpression(
        rest.slice(marker + 2, cursor - 1),
        bindings,
        depth + 1,
      );
      if (evaluated === null) return null;
      result += evaluated;
      rest = rest.slice(cursor);
    }
  }

  const member = value.match(/^([A-Za-z_$][\w$]*)\s*(?:\.\s*([A-Za-z_$][\w$]*)|\[\s*(['"`])((?:\\.|(?!\3)[\s\S])*)\3\s*\]|\[\s*(\d+)\s*\])$/);
  if (member) {
    const key = member[2] ?? (member[4] !== undefined ? decodeEscapes(member[4]) : member[5]);
    return bindings.get(`${member[1]}.${key}`) ?? null;
  }
  if (/^[A-Za-z_$][\w$]*$/.test(value)) {
    return bindings.get(value) ?? null;
  }
  return null;
}

// Coleta bindings literais do arquivo: const/let/var, atribuição simples,
// propriedades de objeto literal e itens de array literal.
function collectLiteralBindings(masked) {
  const bindings = new Map();
  const declarations = [];
  const declarationRe =
    /\b(?:const|let|var)\s+([A-Za-z_$][\w$]*)\s*(?::[^=;]+)?=\s*([^;]+)/g;
  for (const match of masked.matchAll(declarationRe)) {
    declarations.push([match[1], match[2]]);
  }
  const assignmentRe = /(?:^|[;\n{}])\s*([A-Za-z_$][\w$]*)\s*=\s*([^;\n]+)/g;
  for (const match of masked.matchAll(assignmentRe)) {
    declarations.push([match[1], match[2]]);
  }

  for (let pass = 0; pass < 4; pass += 1) {
    for (const [name, expression] of declarations) {
      const trimmed = stripOuterParens(expression.trim());
      if (trimmed.startsWith("{") && trimmed.endsWith("}")) {
        for (const entry of splitTopLevel(trimmed.slice(1, -1), ",")) {
          const prop = entry.match(
            /^\s*(?:([A-Za-z_$][\w$]*)|(['"`])((?:\\.|(?!\2)[\s\S])*)\2)\s*:\s*([\s\S]+)$/,
          );
          if (!prop) continue;
          const key = prop[1] ?? decodeEscapes(prop[3]);
          const evaluated = evaluateLiteralExpression(prop[4], bindings);
          if (evaluated !== null) bindings.set(`${name}.${key}`, evaluated);
        }
        continue;
      }
      if (trimmed.startsWith("[") && trimmed.endsWith("]")) {
        splitTopLevel(trimmed.slice(1, -1), ",").forEach((entry, itemIndex) => {
          const evaluated = evaluateLiteralExpression(entry, bindings);
          if (evaluated !== null) bindings.set(`${name}.${itemIndex}`, evaluated);
        });
        continue;
      }
      const evaluated = evaluateLiteralExpression(expression, bindings);
      if (evaluated !== null) bindings.set(name, evaluated);
    }
  }
  return bindings;
}

// ---------------------------------------------------------------------------
// Extração de referências
// ---------------------------------------------------------------------------

function isAllInlineTypeBraces(clause) {
  const braces = clause.match(/\{([\s\S]*)\}/);
  if (!braces) return false;
  const beforeBraces = clause.slice(0, clause.indexOf("{")).replace(/,/g, "").trim();
  if (beforeBraces !== "") return false; // default/namespace runtime
  const entries = braces[1].split(",").map((entry) => entry.trim()).filter(Boolean);
  return entries.length > 0 && entries.every((entry) => /^type\s+/.test(entry));
}

export function extractImportReferences(source) {
  const masked = maskCommentsAndRegex(source);
  // Bindings literais só importam para chamadas; arquivo só com import
  // estático não paga a coleta.
  const bindings = /\b(?:import\s*\(|require\b|(?:vi|jest)\s*\.|new\s+URL\s*\()/.test(masked)
    ? collectLiteralBindings(masked)
    : new Map();
  const references = [];
  const push = (specifier, typeOnly, kind) => {
    if (specifier !== null && specifier !== undefined && specifier !== "") {
      references.push({ specifier, typeOnly, kind });
    }
  };

  // import/export ... from "spec" (specifier estático é sempre literal).
  const fromRe =
    /\b(import|export)\s+(type\s+)?([^;"']*?)\s*\bfrom\s*(['"])((?:\\.|(?!\4)[\s\S])*?)\4/g;
  for (const match of masked.matchAll(fromRe)) {
    const [, keyword, typeKeyword, clause, , raw] = match;
    if (keyword === "export" && !/^(?:\*|\{)/.test(clause.trim())) continue;
    const typeOnly = Boolean(typeKeyword) || isAllInlineTypeBraces(clause);
    push(decodeEscapes(raw), typeOnly, typeOnly ? `${keyword}-type` : keyword);
  }

  // import "spec" (side-effect).
  const sideEffectRe = /\bimport\s*(['"])((?:\\.|(?!\1)[\s\S])*?)\1/g;
  for (const match of masked.matchAll(sideEffectRe)) {
    push(decodeEscapes(match[2]), false, "import");
  }

  // Chamadas com expressão: import(...), require(...), require.resolve(...),
  // vi/jest.mock/doMock/unmock(...), new URL(..., import.meta.url).
  const callRe =
    /\b(import|require(?:\s*\.\s*resolve)?|(?:vi|jest)\s*\.\s*(?:doMock|unmock|mock)|URL)\s*\(/g;
  for (const match of masked.matchAll(callRe)) {
    const isUrl = match[1] === "URL";
    if (isUrl && !/\bnew\s+$/.test(masked.slice(Math.max(0, match.index - 12), match.index))) {
      continue;
    }
    // import.meta / obj.import(...) não são dynamic import.
    if (match[1] === "import" && masked[match.index - 1] === ".") continue;
    const openParen = match.index + match[0].length - 1;
    let depth = 0;
    let cursor = openParen;
    for (; cursor < masked.length; cursor += 1) {
      const current = masked[cursor];
      if (current === "'" || current === '"' || current === "`") {
        const literal = readLiteral(masked, cursor);
        cursor = (literal ? literal.end : cursor + 1) - 1;
        continue;
      }
      if (current === "(") depth += 1;
      else if (current === ")") {
        depth -= 1;
        if (depth === 0) break;
      }
    }
    if (depth !== 0) continue;
    const argsText = masked.slice(openParen + 1, cursor);
    const firstArg = splitTopLevel(argsText, ",")[0];
    const kind = match[1] === "import"
      ? "dynamic-import"
      : isUrl
        ? "url"
        : match[1].startsWith("require")
          ? "require"
          : "mock";
    push(evaluateLiteralExpression(firstArg, bindings), false, kind);
  }

  const deduped = new Map();
  for (const reference of references) {
    const key = `${reference.kind}|${reference.typeOnly}|${reference.specifier}`;
    deduped.set(key, reference);
  }
  return [...deduped.values()];
}

// ---------------------------------------------------------------------------
// Normalização canônica e resolução de camada
// ---------------------------------------------------------------------------

function collapseSegments(segments) {
  const collapsed = [];
  for (const segment of segments) {
    if (segment === "" || segment === ".") continue;
    if (segment === "..") collapsed.pop();
    else collapsed.push(segment);
  }
  return collapsed;
}

function canonicalLayerSegment(segment) {
  const lower = segment?.toLowerCase();
  return LAYERS.includes(lower) ? lower : null;
}

// Forma canônica "@/camada/resto" sem extensão/index/query, ou null se o
// specifier não aponta para dentro de src/<camada>.
function canonicalizeSpecifier(specifier) {
  let value = normalize(specifier).split(/[?#]/)[0];
  value = value.replace(/^(?:\.\/)?src\//, "@/").replace(/^\/src\//, "@/");
  if (!value.startsWith("@")) return null;
  const segments = collapseSegments(value.slice(1).split("/"));
  const layer = canonicalLayerSegment(segments[0]);
  if (!layer) return null;
  segments[0] = layer;
  let canonical = `@/${segments.join("/")}`;
  canonical = canonical.replace(/\/(?:index)\.(?:ts|tsx|js|jsx|mts|cts|mjs|cjs)$/i, "");
  canonical = canonical.replace(/\.(?:ts|tsx|js|jsx|mts|cts|mjs|cjs)$/i, "");
  canonical = canonical.replace(/\/index$/i, "");
  return canonical;
}

function layerFromCanonical(canonical) {
  return canonical?.match(/^@\/(app|modules|core|shared|integrations)(?:\/|$)/)?.[1] ?? null;
}

function layerFromPath(rootDir, filePath) {
  const relativePath = normalize(path.relative(rootDir, filePath));
  const match = relativePath.match(/^src\/(app|modules|core|shared|integrations)(?:\/|$)/i);
  return match ? match[1].toLowerCase() : null;
}

// Relativo resolve lexicalmente (alvo pode não existir, ser .mts ou estar
// atrás de symlink); se existir, o realpath também conta como camada-alvo.
function resolveRelativeCanonical(rootDir, sourceFile, specifier) {
  const clean = normalize(specifier).split(/[?#]/)[0];
  const lexical = path.resolve(path.dirname(sourceFile), clean);
  const toCanonical = (absolute) => {
    const relativePath = normalize(path.relative(rootDir, absolute));
    if (relativePath.startsWith("../") || path.isAbsolute(relativePath)) return null;
    return canonicalizeSpecifier(`@/${relativePath.replace(/^src\//, "")}`);
  };
  const canonicals = new Set();
  const lexicalCanonical = toCanonical(lexical);
  if (lexicalCanonical) canonicals.add(lexicalCanonical);
  try {
    const real = fs.realpathSync(lexical);
    const realCanonical = toCanonical(real);
    if (realCanonical) canonicals.add(realCanonical);
  } catch {
    // Alvo inexistente: a forma lexical já decide (fail-closed).
  }
  return [...canonicals];
}

function isAllowedException(sourceLayer, targetLayer, canonical) {
  return ALLOWED_REVERSE_RUNTIME_IMPORT_EXCEPTIONS.some(
    (rule) =>
      rule.sourceLayer === sourceLayer
      && rule.targetLayer === targetLayer
      && rule.specifiers.has(canonical),
  );
}

function walk(dir, ancestorRealDirs = new Set()) {
  let realDir;
  try {
    realDir = fs.realpathSync(dir);
  } catch {
    return [];
  }
  // Só ciclo na ancestralidade para a descida: o mesmo diretório real atrás
  // de symlink em outra camada precisa ser varrido com a camada lexical
  // daquela posição, senão o symlink vira esconderijo.
  if (ancestorRealDirs.has(realDir)) return [];
  const ancestors = new Set(ancestorRealDirs);
  ancestors.add(realDir);

  let entries;
  try {
    entries = fs.readdirSync(dir, { withFileTypes: true });
  } catch {
    return [];
  }
  const files = [];
  for (const entry of entries) {
    if (["node_modules", ".git", "dist", "build", "coverage"].includes(entry.name)) {
      continue;
    }
    const fullPath = path.join(dir, entry.name);
    let stat;
    try {
      stat = fs.statSync(fullPath); // segue symlink
    } catch {
      // Symlink quebrado com nome de código: fail-closed, entra na varredura
      // e vira violação de leitura em vez de sumir em silêncio.
      if (CODE_FILE_RE.test(entry.name)) files.push(fullPath);
      continue;
    }
    if (stat.isDirectory()) {
      files.push(...walk(fullPath, ancestors));
    } else if (stat.isFile() && CODE_FILE_RE.test(entry.name)) {
      files.push(fullPath);
    }
  }
  return files;
}

export function collectReverseLayerScan(
  rootDir = process.cwd(),
  { checkStaleExceptions = false } = {},
) {
  const srcDir = path.join(rootDir, "src");
  const violations = [];
  const scanErrors = [];
  const filesByLayer = Object.fromEntries(
    LAYERS.map((layer) => [layer, 0]),
  );
  let filesScanned = 0;
  const usedExceptions = new Set();

  let srcIsDirectory = false;
  try {
    srcIsDirectory = fs.statSync(srcDir).isDirectory();
  } catch {
    srcIsDirectory = false;
  }
  if (!srcIsDirectory) {
    const message = "src/ nao encontrado; recusando aprovar varredura vazia";
    scanErrors.push(message);
    violations.push({
      kind: "empty-scan",
      file: "src",
      sourceLayer: null,
      targetLayer: null,
      specifier: null,
      importKind: null,
      resolvedTarget: null,
      message,
    });
    return { violations, filesScanned, filesByLayer, scanErrors };
  }

  for (const sourceFile of walk(srcDir)) {
    const sourceLayer = layerFromPath(rootDir, sourceFile);
    if (!sourceLayer) continue;
    filesScanned += 1;
    if (sourceLayer in filesByLayer) filesByLayer[sourceLayer] += 1;
    const relativeFile = normalize(path.relative(rootDir, sourceFile));

    let content;
    try {
      content = fs.readFileSync(sourceFile, "utf8");
    } catch {
      violations.push({
        kind: "unreadable-source-file",
        file: relativeFile,
        sourceLayer,
        targetLayer: null,
        specifier: null,
        importKind: null,
        resolvedTarget: null,
        message: "Arquivo de código ilegível/symlink quebrado na camada",
      });
      continue;
    }

    for (const reference of extractImportReferences(content)) {
      if (reference.typeOnly) continue;

      const canonicals = reference.specifier.startsWith(".")
        ? resolveRelativeCanonical(rootDir, sourceFile, reference.specifier)
        : [canonicalizeSpecifier(reference.specifier)].filter(Boolean);

      for (const canonical of canonicals) {
        const targetLayer = layerFromCanonical(canonical);
        if (!targetLayer || targetLayer === sourceLayer) continue;
        if (!FORBIDDEN_RUNTIME_TARGETS[sourceLayer].has(targetLayer)) continue;
        if (isAllowedException(sourceLayer, targetLayer, canonical)) {
          usedExceptions.add(`${sourceLayer}->${targetLayer}:${canonical}`);
          continue;
        }

        violations.push({
          kind: "reverse-layer-runtime-import",
          file: relativeFile,
          sourceLayer,
          targetLayer,
          specifier: reference.specifier,
          importKind: reference.kind,
          resolvedTarget: canonical.replace(/^@\//, "src/"),
          message: `Runtime dependency reversa: ${sourceLayer} -> ${targetLayer}`,
        });
      }
    }
  }

  // Fail-closed: varredura vazia ou camada sem arquivos nao prova nada.
  if (filesScanned === 0) {
    const message =
      "src/ sem arquivos de codigo; varredura vazia nao aprova";
    scanErrors.push(message);
    violations.push({
      kind: "empty-scan",
      file: "src",
      sourceLayer: null,
      targetLayer: null,
      specifier: null,
      importKind: null,
      resolvedTarget: null,
      message,
    });
  } else {
    for (const [layer, count] of Object.entries(filesByLayer)) {
      if (count === 0) {
        const message = `src/${layer} sem arquivos de codigo; recusando aprovar scan vazio`;
        scanErrors.push(message);
        violations.push({
          kind: "empty-scan",
          file: `src/${layer}`,
          sourceLayer: layer,
          targetLayer: null,
          specifier: null,
          importKind: null,
          resolvedTarget: null,
          message,
        });
      }
    }
  }

  // Excecao permitida sem uso runtime e vaga guardada para reintroduzir o
  // import depois: no gate CLI (arvore completa) ela reprova como stale.
  if (checkStaleExceptions && scanErrors.length === 0) {
    for (const exception of ALLOWED_REVERSE_RUNTIME_IMPORT_EXCEPTIONS) {
      for (const specifier of exception.specifiers) {
        const key = `${exception.sourceLayer}->${exception.targetLayer}:${specifier}`;
        if (!usedExceptions.has(key)) {
          violations.push({
            kind: "stale-exception",
            file: `src/${exception.sourceLayer}`,
            sourceLayer: exception.sourceLayer,
            targetLayer: exception.targetLayer,
            specifier,
            importKind: null,
            resolvedTarget: specifier.replace(/^@\//, "src/"),
            message: `Excecao stale sem uso runtime: ${exception.sourceLayer} -> ${exception.targetLayer} via ${specifier}`,
          });
        }
      }
    }
  }

  violations.sort((a, b) =>
    `${a.file}|${a.specifier}|${a.importKind}`.localeCompare(
      `${b.file}|${b.specifier}|${b.importKind}`,
    ),
  );
  return { violations, filesScanned, filesByLayer, scanErrors };
}

export function collectReverseLayerViolations(rootDir = process.cwd()) {
  return collectReverseLayerScan(rootDir).violations;
}

function main() {
  const jsonOutput = process.argv.includes("--json");
  const rootArg = process.argv.slice(2).find((arg) => arg !== "--json");
  const scan = collectReverseLayerScan(rootArg ?? process.cwd(), {
    checkStaleExceptions: true,
  });
  const { violations, filesScanned, scanErrors } = scan;

  if (jsonOutput) {
    console.log(
      JSON.stringify({ filesScanned, scanErrors, violations }, null, 2),
    );
  } else if (violations.length === 0) {
    console.log(
      `Reverse-layer runtime imports: nenhum item (${filesScanned} arquivos varridos).`,
    );
  } else {
    console.error(
      `Reverse-layer runtime imports: ${violations.length} (${filesScanned} arquivos varridos)`,
    );
    for (const violation of violations) {
      console.error(
        violation.kind === "reverse-layer-runtime-import"
          ? `- ${violation.file}: ${violation.sourceLayer} -> ${violation.targetLayer} via ${violation.specifier}`
          : `- ${violation.message}`,
      );
    }
  }

  if (violations.length > 0) process.exit(1);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main();
}
