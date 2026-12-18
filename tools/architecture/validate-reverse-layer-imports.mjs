#!/usr/bin/env node

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const CODE_FILE_RE = /\.(?:ts|tsx|js|jsx|mjs|cjs)$/;
const LAYERS = new Set(["app", "modules", "core", "shared", "integrations"]);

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
    specifiers: new Set([
      "@/app/config/launchScope",
      "@/app/config/modules",
    ]),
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

function isAllowedReverseRuntimeImportException(
  sourceLayer,
  targetLayer,
  specifier,
) {
  return ALLOWED_REVERSE_RUNTIME_IMPORT_EXCEPTIONS.some(
    (rule) =>
      rule.sourceLayer === sourceLayer
      && rule.targetLayer === targetLayer
      && rule.specifiers.has(specifier),
  );
}

function maskComments(source) {
  let result = "";
  let state = "code";

  for (let index = 0; index < source.length; index += 1) {
    const current = source[index];
    const next = source[index + 1];

    if (state === "line-comment") {
      if (current === "\n") {
        state = "code";
        result += current;
      } else {
        result += " ";
      }
      continue;
    }

    if (state === "block-comment") {
      if (current === "*" && next === "/") {
        result += "  ";
        index += 1;
        state = "code";
      } else {
        result += current === "\n" ? "\n" : " ";
      }
      continue;
    }

    if (state === "single-quote" || state === "double-quote" || state === "template") {
      result += current;
      if (current === "\\") {
        if (next !== undefined) {
          result += next;
          index += 1;
        }
        continue;
      }
      if (
        (state === "single-quote" && current === "'")
        || (state === "double-quote" && current === '"')
        || (state === "template" && current === "`")
      ) {
        state = "code";
      }
      continue;
    }

    if (current === "/" && next === "/") {
      result += "  ";
      index += 1;
      state = "line-comment";
      continue;
    }
    if (current === "/" && next === "*") {
      result += "  ";
      index += 1;
      state = "block-comment";
      continue;
    }
    if (current === "'") state = "single-quote";
    if (current === '"') state = "double-quote";
    if (current === "`") state = "template";
    result += current;
  }

  return result;
}

function collectMatches(source, regex, typeOnly, kind, references) {
  for (const match of source.matchAll(regex)) {
    references.push({
      specifier: match[1],
      typeOnly,
      kind,
    });
  }
}

export function extractImportReferences(source) {
  const content = maskComments(source);
  const references = [];

  collectMatches(
    content,
    /\bimport\s+type\s+[\s\S]*?\s+from\s*["']([^"']+)["']/g,
    true,
    "import-type",
    references,
  );
  collectMatches(
    content,
    /\bexport\s+type\s+(?:\*|\{[\s\S]*?\})\s+from\s*["']([^"']+)["']/g,
    true,
    "export-type",
    references,
  );
  collectMatches(
    content,
    /\bimport\s+(?!type\b)(?:[\s\S]*?\s+from\s*)?["']([^"']+)["']/g,
    false,
    "import",
    references,
  );
  collectMatches(
    content,
    /\bexport\s+(?!type\b)(?:\*|\{[\s\S]*?\})\s+from\s*["']([^"']+)["']/g,
    false,
    "export",
    references,
  );
  collectMatches(
    content,
    /\bimport\s*\(\s*["']([^"']+)["']\s*\)/g,
    false,
    "dynamic-import",
    references,
  );

  const deduped = new Map();
  for (const reference of references) {
    const key = `${reference.kind}|${reference.typeOnly}|${reference.specifier}`;
    deduped.set(key, reference);
  }
  return [...deduped.values()];
}

function walk(dir, scanErrors) {
  let entries;
  try {
    entries = fs.readdirSync(dir, { withFileTypes: true });
  } catch (error) {
    scanErrors.push(`Nao foi possivel varrer ${dir}: ${error.message}`);
    return [];
  }
  const files = [];
  for (const entry of entries) {
    if (["node_modules", ".git", "dist", "build", "coverage"].includes(entry.name)) {
      continue;
    }
    const fullPath = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      files.push(...walk(fullPath, scanErrors));
    } else if (entry.isFile() && CODE_FILE_RE.test(entry.name)) {
      files.push(fullPath);
    } else if (entry.isSymbolicLink()) {
      // Symlink nao varrido em silencio: arquivo de codigo entra na
      // varredura; qualquer outro alvo reprova em vez de esconder import.
      let targetStat = null;
      try {
        targetStat = fs.statSync(fullPath);
      } catch {
        targetStat = null;
      }
      if (targetStat?.isFile() && CODE_FILE_RE.test(entry.name)) {
        files.push(fullPath);
      } else if (CODE_FILE_RE.test(entry.name) || targetStat?.isDirectory()) {
        scanErrors.push(`Symlink nao varrido: ${fullPath}`);
      }
    }
  }
  return files;
}

function layerFromPath(rootDir, filePath) {
  const relativePath = normalize(path.relative(rootDir, filePath));
  const match = relativePath.match(/^src\/(app|modules|core|shared|integrations)(?:\/|$)/);
  return match?.[1] ?? null;
}

function layerFromAlias(specifier) {
  const match = specifier.match(/^@\/(app|modules|core|shared|integrations)(?:\/|$)/);
  return match?.[1] ?? null;
}

function resolveRelativeTarget(rootDir, sourceFile, specifier) {
  if (!specifier.startsWith(".")) return null;

  const unresolved = path.resolve(path.dirname(sourceFile), specifier);
  const candidates = CODE_FILE_RE.test(unresolved)
    ? [unresolved]
    : [
        `${unresolved}.ts`,
        `${unresolved}.tsx`,
        `${unresolved}.js`,
        `${unresolved}.jsx`,
        `${unresolved}.mjs`,
        `${unresolved}.cjs`,
        path.join(unresolved, "index.ts"),
        path.join(unresolved, "index.tsx"),
        path.join(unresolved, "index.js"),
        path.join(unresolved, "index.jsx"),
      ];

  for (const candidate of candidates) {
    if (!fs.existsSync(candidate)) continue;
    if (!fs.statSync(candidate).isFile()) continue;
    const relativePath = normalize(path.relative(rootDir, candidate));
    if (relativePath.startsWith("../") || path.isAbsolute(relativePath)) continue;
    return candidate;
  }
  return null;
}

// Varredura completa + prova de cobertura. collectReverseLayerViolations
// (API historica dos testes unitarios) devolve so as violacoes; o gate de
// CI (main) usa o scan e reprova varredura vazia/incompleta e excecao
// stale: antes, src/ ausente ou vazio aprovava com 0 arquivos e excecao
// sem uso guardava vaga para reintroduzir o import reverso depois.
export function collectReverseLayerScan(rootDir = process.cwd()) {
  const srcDir = path.join(rootDir, "src");
  const violations = [];
  const scanErrors = [];
  const filesByLayer = Object.fromEntries([...LAYERS].map((layer) => [layer, 0]));
  const usedExceptions = new Set();
  let filesScanned = 0;

  let srcStat = null;
  try {
    srcStat = fs.statSync(srcDir);
  } catch {
    srcStat = null;
  }
  if (!srcStat?.isDirectory()) {
    scanErrors.push("src/ nao encontrado: varredura vazia nao aprova.");
    return { filesScanned, filesByLayer, violations, staleExceptions: [], scanErrors };
  }

  for (const sourceFile of walk(srcDir, scanErrors)) {
    const sourceLayer = layerFromPath(rootDir, sourceFile);
    if (!sourceLayer) continue;
    filesScanned += 1;
    filesByLayer[sourceLayer] += 1;

    let content;
    try {
      content = fs.readFileSync(sourceFile, "utf8");
    } catch (error) {
      scanErrors.push(
        `Nao foi possivel ler ${normalize(path.relative(rootDir, sourceFile))}: ${error.message}`,
      );
      continue;
    }
    for (const reference of extractImportReferences(content)) {
      if (reference.typeOnly) continue;

      let targetLayer = layerFromAlias(reference.specifier);
      let targetFile = null;

      if (!targetLayer && reference.specifier.startsWith(".")) {
        targetFile = resolveRelativeTarget(rootDir, sourceFile, reference.specifier);
        if (targetFile) targetLayer = layerFromPath(rootDir, targetFile);
      }

      if (!targetLayer || targetLayer === sourceLayer) continue;
      if (!FORBIDDEN_RUNTIME_TARGETS[sourceLayer].has(targetLayer)) continue;
      if (
        isAllowedReverseRuntimeImportException(
          sourceLayer,
          targetLayer,
          reference.specifier,
        )
      ) {
        usedExceptions.add(`${sourceLayer}->${targetLayer}|${reference.specifier}`);
        continue;
      }

      violations.push({
        kind: "reverse-layer-runtime-import",
        file: normalize(path.relative(rootDir, sourceFile)),
        sourceLayer,
        targetLayer,
        specifier: reference.specifier,
        importKind: reference.kind,
        resolvedTarget: targetFile ? normalize(path.relative(rootDir, targetFile)) : null,
        message: `Runtime dependency reversa: ${sourceLayer} -> ${targetLayer}`,
      });
    }
  }

  if (filesScanned === 0) {
    scanErrors.push("Nenhum arquivo de codigo em src/: varredura vazia nao aprova.");
  }
  for (const layer of LAYERS) {
    if (filesByLayer[layer] === 0) {
      scanErrors.push(
        `Camada src/${layer} sem arquivos de codigo varridos: checkout parcial nao aprova.`,
      );
    }
  }

  const staleExceptions = ALLOWED_REVERSE_RUNTIME_IMPORT_EXCEPTIONS.flatMap((rule) =>
    [...rule.specifiers]
      .filter(
        (specifier) =>
          !usedExceptions.has(`${rule.sourceLayer}->${rule.targetLayer}|${specifier}`),
      )
      .map((specifier) => ({
        sourceLayer: rule.sourceLayer,
        targetLayer: rule.targetLayer,
        specifier,
      })),
  );

  violations.sort((a, b) =>
    `${a.file}|${a.specifier}|${a.importKind}`.localeCompare(
      `${b.file}|${b.specifier}|${b.importKind}`,
    ),
  );

  return { filesScanned, filesByLayer, violations, staleExceptions, scanErrors };
}

export function collectReverseLayerViolations(rootDir = process.cwd()) {
  return collectReverseLayerScan(rootDir).violations;
}

function main() {
  const jsonOutput = process.argv.includes("--json");
  const scan = collectReverseLayerScan();
  const failed =
    scan.violations.length > 0
    || scan.staleExceptions.length > 0
    || scan.scanErrors.length > 0;

  if (jsonOutput) {
    console.log(JSON.stringify(scan, null, 2));
  } else {
    if (scan.scanErrors.length > 0) {
      console.error("Reverse-layer scan incompleto (fail-closed):");
      for (const error of scan.scanErrors) console.error(`- ${error}`);
    }
    if (scan.staleExceptions.length > 0) {
      console.error(
        "Excecoes reverse-layer stale (sem uso runtime; remova a excecao):",
      );
      for (const stale of scan.staleExceptions) {
        console.error(
          `- ${stale.sourceLayer} -> ${stale.targetLayer} via ${stale.specifier}`,
        );
      }
    }
    if (scan.violations.length > 0) {
      console.error(`Reverse-layer runtime imports: ${scan.violations.length}`);
      for (const violation of scan.violations) {
        console.error(
          `- ${violation.file}: ${violation.sourceLayer} -> ${violation.targetLayer} via ${violation.specifier}`,
        );
      }
    }
    if (!failed) {
      console.log(
        `Reverse-layer runtime imports: nenhum item (${scan.filesScanned} arquivos varridos).`,
      );
    }
  }

  if (failed) process.exit(1);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main();
}
