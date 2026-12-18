import fs from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";

/**
 * Fronteiras de delivery (fail-closed):
 * - Nenhum diretorio proibido em src/core/{order-delivery,orders,delivery,logistics}
 *   e nenhum import (alias, relativo, dinamico, require, concatenado) que
 *   resolva para dentro deles. A checagem e pelo alvo resolvido, nao pela
 *   grafia literal "@/core/..." — import relativo escapava do gate.
 * - A arvore vertical e o servico real precisam existir (diretorio/arquivo);
 *   ausencia e violacao, nao skip silencioso. O servico real vive em
 *   src/core/mobility/delivery/services/OrderDeliverySSOTService.ts; o
 *   arquivo homonimo em modules/ e apenas um shim de re-export, e era ele
 *   (1 linha) o unico arquivo lido pela checagem de writes.
 * - Write direto (insert/update/delete/upsert) nas tabelas operacionais e
 *   proibido em TODA a arvore de delivery (modules + core/mobility), em
 *   qualquer grafia: aspas simples/duplas/template, espacos, constante
 *   local de qualquer nome, acesso por propriedade ou colchetes. Writes
 *   devem passar pela RPC transacional.
 */

const FORBIDDEN_CORE_SEGMENTS = [
  "order-delivery",
  "orders",
  "delivery",
  "logistics",
] as const;

const OPERATIONAL_TABLES = [
  "orders",
  "order_items",
  "order_timeline_events",
  "delivery_occurrences",
] as const;

const WRITE_OPERATIONS = ["insert", "update", "delete", "upsert"] as const;

const CODE_FILE_PATTERN = /\.(?:ts|tsx|mts|cts|js|jsx|mjs|cjs)$/;

const VERTICAL_HOME = "src/modules/mobility/delivery";
const CORE_DELIVERY_HOME = "src/core/mobility/delivery";
const DELIVERY_TREES = [VERTICAL_HOME, CORE_DELIVERY_HOME] as const;

// Owner canonico pos-legados: core/mobility/delivery (order/logistics);
 // modules/mobility/delivery e so superficie pausada.
const REQUIRED_DIRECTORIES = [
  VERTICAL_HOME,
  CORE_DELIVERY_HOME,
  `${CORE_DELIVERY_HOME}/order`,
  `${CORE_DELIVERY_HOME}/logistics`,
] as const;

const REQUIRED_SERVICE_FILE =
  "src/core/mobility/delivery/services/OrderDeliverySSOTService.ts";

function toPosix(filePath: string): string {
  return filePath.split(path.sep).join("/");
}

function walkCodeFiles(root: string, relativeDir: string): string[] {
  const absoluteDir = path.join(root, relativeDir);
  const result: string[] = [];
  const visited = new Set<string>();

  const walk = (dir: string): void => {
    let realDir: string;
    try {
      realDir = fs.realpathSync(dir);
    } catch {
      return;
    }
    if (visited.has(realDir)) return;
    visited.add(realDir);

    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const fullPath = path.join(dir, entry.name);
      let stats: fs.Stats;
      try {
        stats = fs.statSync(fullPath);
      } catch {
        continue;
      }
      if (stats.isDirectory()) {
        walk(fullPath);
      } else if (stats.isFile() && CODE_FILE_PATTERN.test(entry.name)) {
        result.push(toPosix(path.relative(root, fullPath)));
      }
    }
  };

  if (fs.existsSync(absoluteDir)) walk(absoluteDir);
  return result.sort();
}

/** Extrai specifiers literais (inclusive concatenacao de literais). */
export function extractImportSpecifiers(source: string): string[] {
  const literal = String.raw`(?:'([^'\n]*)'|"([^"\n]*)"|\`([^\`\n$]*)\`)`;
  const pattern = new RegExp(
    String.raw`\b(?:from|import|require)\s*\(?\s*(${literal}(?:\s*\+\s*${literal})*)`,
    "g",
  );
  const specifiers: string[] = [];
  for (const match of source.matchAll(pattern)) {
    const parts = [...match[1].matchAll(new RegExp(literal, "g"))].map(
      (part) => part[1] ?? part[2] ?? part[3] ?? "",
    );
    specifiers.push(parts.join(""));
  }
  return specifiers;
}

/** Resolve um specifier local para caminho posix relativo a raiz, ou null. */
export function resolveSpecifier(
  fromFileRelative: string,
  specifier: string,
): string | null {
  const clean = specifier
    .replace(/\\/g, "/")
    .split(/[?#]/)[0]
    .replace(/\/{2,}/g, "/");

  let resolved: string;
  if (clean.startsWith("@/")) {
    resolved = `src/${clean.slice(2)}`;
  } else if (clean.startsWith("src/")) {
    resolved = clean;
  } else if (clean.startsWith("./") || clean.startsWith("../")) {
    const fromDir = path.posix.dirname(toPosix(fromFileRelative));
    resolved = path.posix.normalize(path.posix.join(fromDir, clean));
  } else {
    return null;
  }

  resolved = path.posix.normalize(resolved);
  resolved = resolved.replace(/\.(?:ts|tsx|mts|cts|js|jsx|mjs|cjs)$/, "");
  resolved = resolved.replace(/\/index$/, "");
  return resolved.replace(/\/$/, "");
}

export function findForbiddenCoreImports(
  fromFileRelative: string,
  source: string,
): string[] {
  const violations: string[] = [];
  for (const specifier of extractImportSpecifiers(source)) {
    const resolved = resolveSpecifier(fromFileRelative, specifier);
    if (!resolved) continue;
    for (const segment of FORBIDDEN_CORE_SEGMENTS) {
      const forbidden = `src/core/${segment}`;
      if (resolved === forbidden || resolved.startsWith(`${forbidden}/`)) {
        violations.push(
          `Import proibido "${specifier}" (resolve para ${resolved}) encontrado em ${fromFileRelative}`,
        );
      }
    }
  }
  return violations;
}

/** Retorna "tabela.operacao" para cada write direto em tabela operacional. */
export function findDirectDeliveryWrites(source: string): string[] {
  const tableAlternation = OPERATIONAL_TABLES.join("|");

  const aliases = new Map<string, string>();
  const aliasPattern = new RegExp(
    String.raw`\b(?:const|let|var)\s+([A-Za-z_$][\w$]*)\s*(?::[^=;]+)?=\s*(['"\`])(?:public\.)?(${tableAlternation})\2`,
    "g",
  );
  for (const match of source.matchAll(aliasPattern)) {
    aliases.set(match[1], match[3]);
  }

  const identifierAlternation = [...aliases.keys()].join("|");
  const argumentAlternatives = [
    String.raw`(?<quote>['"\`])(?:public\.)?(?<table>${tableAlternation})\k<quote>`,
    String.raw`[A-Za-z_$][\w$]*\.(?<propTable>${tableAlternation})\b`,
    ...(identifierAlternation
      ? [String.raw`(?<alias>${identifierAlternation})\b`]
      : []),
  ].join("|");

  const gap = String.raw`(?:\s|/\*[\s\S]*?\*/)*`;
  const operationAlternation = WRITE_OPERATIONS.join("|");
  const writePattern = new RegExp(
    String.raw`\.from\s*\(\s*(?:${argumentAlternatives})\s*\)${gap}` +
      String.raw`(?:\.\s*(?<op>${operationAlternation})\s*\(|\[\s*(?<bracketQuote>['"\`])(?<bracketOp>${operationAlternation})\k<bracketQuote>\s*\]\s*\()`,
    "g",
  );

  const writes: string[] = [];
  for (const match of source.matchAll(writePattern)) {
    const groups = match.groups ?? {};
    const table =
      groups.table ??
      groups.propTable ??
      (groups.alias ? aliases.get(groups.alias) : undefined);
    const operation = groups.op ?? groups.bracketOp;
    if (table && operation) writes.push(`${table}.${operation}`);
  }
  return writes;
}

export function collectDeliveryBoundaryViolations(root: string): string[] {
  const violations: string[] = [];

  for (const segment of FORBIDDEN_CORE_SEGMENTS) {
    const relativeDir = `src/core/${segment}`;
    if (fs.existsSync(path.join(root, relativeDir))) {
      violations.push(`Diretório proibido em core detectado: ${relativeDir}`);
    }
  }

  for (const relativeDir of REQUIRED_DIRECTORIES) {
    const absoluteDir = path.join(root, relativeDir);
    if (!fs.existsSync(absoluteDir) || !fs.statSync(absoluteDir).isDirectory()) {
      violations.push(
        `Diretório obrigatório do módulo delivery ausente: ${relativeDir}`,
      );
    }
  }

  const servicePath = path.join(root, REQUIRED_SERVICE_FILE);
  if (!fs.existsSync(servicePath) || !fs.statSync(servicePath).isFile()) {
    violations.push(
      `Serviço SSOT de delivery ausente: ${REQUIRED_SERVICE_FILE}`,
    );
  }

  if (!fs.existsSync(path.join(root, "src"))) {
    violations.push("Diretório src ausente; fronteiras não verificáveis.");
    return violations;
  }

  for (const file of walkCodeFiles(root, "src")) {
    const source = fs.readFileSync(path.join(root, file), "utf-8");
    violations.push(...findForbiddenCoreImports(file, source));
  }

  for (const tree of DELIVERY_TREES) {
    for (const file of walkCodeFiles(root, tree)) {
      const source = fs.readFileSync(path.join(root, file), "utf-8");
      for (const write of findDirectDeliveryWrites(source)) {
        violations.push(
          `Write direto (${write}) em tabela operacional detectado em ${file}. Use RPC transacional.`,
        );
      }
    }
  }

  return violations;
}

function main(): void {
  const violations = collectDeliveryBoundaryViolations(process.cwd());

  if (violations.length > 0) {
    console.error("Violação de fronteira arquitetural detectada:\n");
    for (const violation of violations) {
      console.error(`- ${violation}`);
    }
    process.exit(1);
  }

  console.log("Fronteiras arquiteturais de delivery estão válidas.");
}

const invokedAsScript =
  process.argv[1] &&
  import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href;

if (invokedAsScript) {
  main();
}
