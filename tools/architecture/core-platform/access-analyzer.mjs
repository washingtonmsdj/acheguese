import fs from "node:fs";
import path from "node:path";
import * as ts from "typescript";

export const DEFAULT_SOURCE_ROOTS = ["src", "api", "supabase/functions"];

const CODE_FILE_RE = /\.(?:ts|tsx|js|jsx|mjs|cjs|mts|cts)$/;
const IGNORED_DIRECTORY_NAMES = new Set([
  ".git",
  "coverage",
  "dist",
  "node_modules",
  "playwright-report",
  "test-results",
]);
const MUTATION_METHODS = new Set([
  "delete",
  "insert",
  "move",
  "remove",
  "update",
  "upload",
  "upsert",
]);
const TEST_FILE_RE = /(?:^|\/)(?:__fixtures__|__mocks__|__tests__|e2e|tests?)(?:\/|$)|\.(?:spec|test)\.[cm]?[jt]sx?$/;
const GENERATED_FILE_RE = /(?:^|\/)(?:generated|types\.generated)\.[cm]?[jt]s$/;

function normalize(filePath) {
  return filePath.replace(/\\/g, "/");
}

function relativeTo(root, filePath) {
  return normalize(path.relative(root, filePath));
}

function shouldScanFile(relativePath) {
  return (
    CODE_FILE_RE.test(relativePath) &&
    !TEST_FILE_RE.test(relativePath) &&
    !GENERATED_FILE_RE.test(relativePath)
  );
}

function walk(directory, root, output) {
  const stat = fs.lstatSync(directory);
  if (stat.isSymbolicLink() || !stat.isDirectory()) {
    throw new Error(
      `Core platform source root deve ser um diretorio real: ${relativeTo(root, directory)}`,
    );
  }

  for (const entry of fs.readdirSync(directory, { withFileTypes: true })) {
    if (entry.isDirectory() && IGNORED_DIRECTORY_NAMES.has(entry.name)) {
      continue;
    }

    const absolutePath = path.join(directory, entry.name);
    if (entry.isSymbolicLink()) {
      throw new Error(
        `Core platform nao escaneia symlink (acesso ficaria invisivel): ${relativeTo(root, absolutePath)}`,
      );
    }
    if (entry.isDirectory()) {
      walk(absolutePath, root, output);
      continue;
    }

    const relativePath = relativeTo(root, absolutePath);
    if (entry.isFile() && shouldScanFile(relativePath)) {
      output.push(absolutePath);
    }
  }
}

function getMethodName(callExpression, bindings = new Map()) {
  const expression = callExpression.expression;
  if (ts.isPropertyAccessExpression(expression)) {
    return expression.name.text;
  }
  if (
    ts.isElementAccessExpression(expression) &&
    expression.argumentExpression
  ) {
    return getStaticString(expression.argumentExpression, bindings);
  }
  return null;
}

function getReceiver(callExpression) {
  const expression = callExpression.expression;
  if (ts.isPropertyAccessExpression(expression) || ts.isElementAccessExpression(expression)) {
    return expression.expression;
  }
  return null;
}

function getStaticString(node, bindings = new Map()) {
  if (!node) return null;
  if (ts.isStringLiteralLike(node) || ts.isNoSubstitutionTemplateLiteral(node)) {
    return node.text;
  }
  if (ts.isTemplateExpression(node)) {
    let value = node.head.text;
    for (const span of node.templateSpans) {
      const part = getStaticString(span.expression, bindings);
      if (part === null) return null;
      value += part + span.literal.text;
    }
    return value;
  }
  if (
    ts.isBinaryExpression(node) &&
    node.operatorToken.kind === ts.SyntaxKind.PlusToken
  ) {
    const left = getStaticString(node.left, bindings);
    const right = getStaticString(node.right, bindings);
    return left === null || right === null ? null : left + right;
  }
  if (
    ts.isAsExpression(node) ||
    ts.isSatisfiesExpression(node) ||
    ts.isTypeAssertionExpression(node) ||
    ts.isParenthesizedExpression(node) ||
    ts.isNonNullExpression(node)
  ) {
    return getStaticString(node.expression, bindings);
  }
  if (ts.isIdentifier(node)) return bindings.get(node.text) ?? null;
  if (ts.isPropertyAccessExpression(node)) {
    return bindings.get(node.getText().replace(/\s+/g, "")) ?? null;
  }
  if (ts.isElementAccessExpression(node) && node.argumentExpression) {
    const key = getStaticString(node.argumentExpression, bindings);
    if (key === null) return null;
    const owner = node.expression.getText().replace(/\s+/g, "");
    return bindings.get(`${owner}.${key}`) ?? null;
  }
  return null;
}

function bindingNamesOf(nameNode, output) {
  if (ts.isIdentifier(nameNode)) {
    output.push(nameNode.text);
    return;
  }
  for (const element of nameNode.elements) {
    if (ts.isBindingElement(element)) bindingNamesOf(element.name, output);
  }
}

function rootIdentifierText(node) {
  let cursor = node;
  while (
    ts.isPropertyAccessExpression(cursor) ||
    ts.isElementAccessExpression(cursor)
  ) {
    cursor = cursor.expression;
  }
  return ts.isIdentifier(cursor) || cursor.kind === ts.SyntaxKind.ThisKeyword
    ? cursor.getText().replace(/\s+/g, "")
    : null;
}

// Um binding estatico so e confiavel se o nome tem uma unica declaracao no
// arquivo e nunca e reatribuido, sombreado por parametro ou mutado via
// propriedade. Qualquer duvida envenena o nome: o recurso vira dinamico e
// cai no baseline, nunca num recurso estatico errado (verde falso).
function collectStaticBindings(sourceFile) {
  const poisoned = new Set();
  const declarationCounts = new Map();
  const candidates = [];

  function poison(name) {
    if (name) poisoned.add(name);
  }
  function poisonRoot(node) {
    const root = rootIdentifierText(node);
    // this.x = ... envenena so this.x; obj.x = ... envenena obj inteiro.
    if (root && root !== "this") poison(root);
    poison(node.getText(sourceFile).replace(/\s+/g, ""));
  }

  function scan(node) {
    if (ts.isParameter(node)) {
      const names = [];
      bindingNamesOf(node.name, names);
      names.forEach(poison);
    }
    if (ts.isCatchClause(node) && node.variableDeclaration) {
      const names = [];
      bindingNamesOf(node.variableDeclaration.name, names);
      names.forEach(poison);
    }
    if (
      (ts.isFunctionDeclaration(node) ||
        ts.isClassDeclaration(node) ||
        ts.isEnumDeclaration(node)) &&
      node.name
    ) {
      // Enum vira candidato abaixo; funcao/classe com o mesmo nome de uma
      // variavel e redeclaracao, entao conta como declaracao concorrente.
      if (!ts.isEnumDeclaration(node)) {
        declarationCounts.set(
          node.name.text,
          (declarationCounts.get(node.name.text) ?? 0) + 1,
        );
      }
    }
    if (ts.isImportSpecifier(node) || ts.isImportClause(node)) {
      if (ts.isImportClause(node) && node.name) poison(node.name.text);
      if (ts.isImportSpecifier(node)) poison(node.name.text);
    }
    if (ts.isNamespaceImport(node)) poison(node.name.text);
    if (ts.isVariableDeclaration(node)) {
      const names = [];
      bindingNamesOf(node.name, names);
      for (const name of names) {
        declarationCounts.set(name, (declarationCounts.get(name) ?? 0) + 1);
      }
      if (ts.isIdentifier(node.name) && node.initializer) {
        candidates.push(node);
      }
    }
    if (
      ts.isBinaryExpression(node) &&
      node.operatorToken.kind >= ts.SyntaxKind.FirstAssignment &&
      node.operatorToken.kind <= ts.SyntaxKind.LastAssignment
    ) {
      poisonRoot(node.left);
    }
    if (
      (ts.isPrefixUnaryExpression(node) ||
        ts.isPostfixUnaryExpression(node)) &&
      (node.operator === ts.SyntaxKind.PlusPlusToken ||
        node.operator === ts.SyntaxKind.MinusMinusToken)
    ) {
      poisonRoot(node.operand);
    }
    if (
      ts.isDeleteExpression(node) &&
      (ts.isPropertyAccessExpression(node.expression) ||
        ts.isElementAccessExpression(node.expression))
    ) {
      poisonRoot(node.expression);
    }
    if (
      ts.isCallExpression(node) &&
      ts.isPropertyAccessExpression(node.expression) &&
      node.expression.expression.getText(sourceFile) === "Object" &&
      node.expression.name.text === "assign" &&
      node.arguments[0]
    ) {
      poisonRoot(node.arguments[0]);
    }
    ts.forEachChild(node, scan);
  }
  scan(sourceFile);
  for (const [name, count] of declarationCounts) {
    if (count > 1) poison(name);
  }

  const bindings = new Map();
  // Duas passadas para constantes que referenciam constantes anteriores.
  for (let pass = 0; pass < 2; pass += 1) {
    for (const node of candidates) {
      const name = node.name.text;
      if (poisoned.has(name)) continue;
      const directValue = getStaticString(node.initializer, bindings);
      if (directValue !== null) bindings.set(name, directValue);

      const initializer = ts.isAsExpression(node.initializer)
        ? node.initializer.expression
        : node.initializer;
      if (ts.isObjectLiteralExpression(initializer)) {
        for (const property of initializer.properties) {
          if (!ts.isPropertyAssignment(property)) continue;
          const propertyName = property.name
            .getText(sourceFile)
            .replace(/["']/g, "");
          const key = `${name}.${propertyName}`;
          if (poisoned.has(key)) continue;
          const propertyValue = getStaticString(
            property.initializer,
            bindings,
          );
          if (propertyValue !== null) bindings.set(key, propertyValue);
        }
      }
    }
  }

  function collectMembers(node) {
    if (
      ts.isPropertyDeclaration(node) &&
      node.initializer &&
      (ts.isIdentifier(node.name) || ts.isStringLiteralLike(node.name))
    ) {
      const key = `this.${node.name.text}`;
      const readonly = node.modifiers?.some(
        (modifier) => modifier.kind === ts.SyntaxKind.ReadonlyKeyword,
      );
      if (readonly && !poisoned.has(key) && !poisoned.has("this")) {
        const propertyValue = getStaticString(node.initializer, bindings);
        if (propertyValue !== null) bindings.set(key, propertyValue);
      }
    }
    if (ts.isEnumDeclaration(node) && !poisoned.has(node.name.text)) {
      for (const member of node.members) {
        if (!member.initializer) continue;
        const memberName = member.name.getText(sourceFile).replace(/["']/g, "");
        const memberValue = getStaticString(member.initializer, bindings);
        if (memberValue !== null) {
          bindings.set(`${node.name.text}.${memberName}`, memberValue);
        }
      }
    }
    ts.forEachChild(node, collectMembers);
  }
  collectMembers(sourceFile);
  return bindings;
}

function collectFollowingChainMethods(callExpression, bindings = new Map()) {
  const methods = [];
  let cursor = callExpression;

  while (cursor.parent) {
    const parent = cursor.parent;
    if (
      (ts.isPropertyAccessExpression(parent) || ts.isElementAccessExpression(parent)) &&
      parent.expression === cursor
    ) {
      const propertyName = ts.isPropertyAccessExpression(parent)
        ? parent.name.text
        : getStaticString(parent.argumentExpression, bindings);
      if (propertyName) methods.push(propertyName);
      cursor = parent;
      continue;
    }
    if (ts.isCallExpression(parent) && parent.expression === cursor) {
      cursor = parent;
      continue;
    }
    break;
  }

  return methods;
}

function getLine(sourceFile, node) {
  return sourceFile.getLineAndCharacterOfPosition(node.getStart(sourceFile)).line + 1;
}

function isStorageReceiver(receiver, sourceFile) {
  if (!receiver) return false;
  const text = receiver.getText(sourceFile).replace(/\s+/g, "");
  return text === "storage" || text.endsWith(".storage") || text.includes(".storage.");
}

function isNonDatabaseFromReceiver(receiver, sourceFile) {
  if (!receiver) return false;
  const text = receiver.getText(sourceFile).replace(/\s+/g, "");
  return /(?:^|\.)(?:Array|Buffer|Uint8Array|Uint16Array|Uint32Array|Int8Array|Int16Array|Int32Array|Float32Array|Float64Array|BigInt64Array|BigUint64Array)$/.test(
    text,
  );
}

function accessRecord(kind, resource, file, line, access, detail) {
  return {
    kind,
    resource,
    file,
    line,
    access,
    ...(detail ? { detail } : {}),
  };
}

function scriptKindFor(filePath) {
  if (filePath.endsWith(".tsx")) return ts.ScriptKind.TSX;
  if (filePath.endsWith(".mts") || filePath.endsWith(".cts")) return ts.ScriptKind.TS;
  if (filePath.endsWith(".jsx")) return ts.ScriptKind.JSX;
  if (filePath.endsWith(".js") || filePath.endsWith(".mjs") || filePath.endsWith(".cjs")) {
    return ts.ScriptKind.JS;
  }
  return ts.ScriptKind.TS;
}

function isLegacyInteractionSpecifier(specifier) {
  return (
    specifier === "@/core/interaction" ||
    specifier.startsWith("@/core/interaction/") ||
    /(?:^|\/)core\/interaction(?:\/|$)/.test(specifier)
  );
}

export function analyzeSourceText(sourceText, file = "inline.ts") {
  const sourceFile = ts.createSourceFile(
    file,
    sourceText,
    ts.ScriptTarget.Latest,
    true,
    scriptKindFor(file),
  );
  const staticBindings = collectStaticBindings(sourceFile);
  const records = [];
  const fromCallRecords = new Map();
  const queryVariables = new Map();

  function findFromRecord(node) {
    let cursor = node;
    while (cursor) {
      if (fromCallRecords.has(cursor)) return fromCallRecords.get(cursor);
      if (
        ts.isCallExpression(cursor) ||
        ts.isPropertyAccessExpression(cursor) ||
        ts.isElementAccessExpression(cursor)
      ) {
        cursor = cursor.expression;
        continue;
      }
      if (
        ts.isAwaitExpression(cursor) ||
        ts.isParenthesizedExpression(cursor) ||
        ts.isAsExpression(cursor) ||
        ts.isNonNullExpression(cursor)
      ) {
        cursor = cursor.expression;
        continue;
      }
      return null;
    }
    return null;
  }

  function receiverRootIdentifier(node) {
    let cursor = node;
    while (
      cursor &&
      (ts.isCallExpression(cursor) ||
        ts.isPropertyAccessExpression(cursor) ||
        ts.isElementAccessExpression(cursor))
    ) {
      cursor = cursor.expression;
    }
    return cursor && ts.isIdentifier(cursor) ? cursor.text : null;
  }

  function recordModuleSpecifier(node, specifierNode) {
    const specifier = getStaticString(specifierNode, staticBindings);
    if (specifier && isLegacyInteractionSpecifier(specifier)) {
      records.push(
        accessRecord(
          "legacy-interaction-import",
          specifier,
          file,
          getLine(sourceFile, node),
          "import",
        ),
      );
    }
  }

  function visit(node) {
    if (
      ts.isImportEqualsDeclaration(node) &&
      ts.isExternalModuleReference(node.moduleReference)
    ) {
      recordModuleSpecifier(node, node.moduleReference.expression);
    }

    if (
      ts.isVariableDeclaration(node) &&
      ts.isIdentifier(node.name) &&
      node.name.text === "feedService" &&
      node.initializer &&
      /(?:^|\.)postService$/.test(
        node.initializer.getText(sourceFile).replace(/\s+/g, ""),
      )
    ) {
      records.push(
        accessRecord(
          "feed-service-alias",
          "postService-as-feedService",
          file,
          getLine(sourceFile, node),
          "export",
        ),
      );
    }

    if (ts.isImportDeclaration(node) || ts.isExportDeclaration(node)) {
      if (node.moduleSpecifier) recordModuleSpecifier(node, node.moduleSpecifier);
    }

    if (ts.isExportDeclaration(node) && node.exportClause && ts.isNamedExports(node.exportClause)) {
      for (const element of node.exportClause.elements) {
        const sourceName = element.propertyName?.text ?? element.name.text;
        if (sourceName === "postService" && element.name.text === "feedService") {
          records.push(
            accessRecord(
              "feed-service-alias",
              "postService-as-feedService",
              file,
              getLine(sourceFile, element),
              "export",
            ),
          );
        }
      }
    }

    if (ts.isCallExpression(node)) {
      if (node.expression.kind === ts.SyntaxKind.ImportKeyword) {
        recordModuleSpecifier(node, node.arguments[0]);
      }
      if (
        (ts.isIdentifier(node.expression) &&
          node.expression.text === "require") ||
        (ts.isPropertyAccessExpression(node.expression) &&
          node.expression.name.text === "require")
      ) {
        recordModuleSpecifier(node, node.arguments[0]);
      }

      const methodName = getMethodName(node, staticBindings);
      // Cadeia partida: const q = db.from("t"); q.delete() e escrita,
      // nao leitura, mesmo sem metodo de mutacao na cadeia original.
      if (methodName && MUTATION_METHODS.has(methodName)) {
        const rootName = receiverRootIdentifier(getReceiver(node));
        const queryRecord = rootName ? queryVariables.get(rootName) : null;
        if (queryRecord) queryRecord.access = "write";
      }
      const firstArgument = node.arguments[0];
      const staticResource = getStaticString(firstArgument, staticBindings);
      const line = getLine(sourceFile, node);

      if (methodName === "from") {
        const receiver = getReceiver(node);
        if (isNonDatabaseFromReceiver(receiver, sourceFile)) {
          ts.forEachChild(node, visit);
          return;
        }
        const chainMethods = collectFollowingChainMethods(node, staticBindings);
        const access = chainMethods.some((method) => MUTATION_METHODS.has(method))
          ? "write"
          : "read";
        const detail = staticResource ? undefined : firstArgument?.getText(sourceFile) ?? "missing";

        const record = accessRecord(
          isStorageReceiver(receiver, sourceFile)
            ? staticResource
              ? "storage"
              : "dynamic-storage"
            : staticResource
              ? "table"
              : "dynamic-table",
          staticResource ?? "<dynamic>",
          file,
          line,
          access,
          detail,
        );
        records.push(record);
        fromCallRecords.set(node, record);
      } else if (methodName === "rpc") {
        records.push(
          accessRecord(
            staticResource ? "rpc" : "dynamic-rpc",
            staticResource ?? "<dynamic>",
            file,
            line,
            "execute",
            staticResource ? undefined : firstArgument?.getText(sourceFile) ?? "missing",
          ),
        );
      } else if (methodName === "channel") {
        records.push(
          accessRecord(
            staticResource ? "channel" : "dynamic-channel",
            staticResource ?? "<dynamic>",
            file,
            line,
            "connect",
            staticResource ? undefined : firstArgument?.getText(sourceFile) ?? "missing",
          ),
        );
      }
    }

    ts.forEachChild(node, visit);

    if (
      ts.isVariableDeclaration(node) &&
      ts.isIdentifier(node.name) &&
      node.initializer
    ) {
      const record = findFromRecord(node.initializer);
      if (record) queryVariables.set(node.name.text, record);
      else queryVariables.delete(node.name.text);
    }
    if (
      ts.isBinaryExpression(node) &&
      node.operatorToken.kind === ts.SyntaxKind.EqualsToken &&
      ts.isIdentifier(node.left)
    ) {
      const record = findFromRecord(node.right);
      if (record) queryVariables.set(node.left.text, record);
      else queryVariables.delete(node.left.text);
    }
  }

  visit(sourceFile);
  return records.sort(compareRecords);
}

function compareRecords(left, right) {
  return (
    left.kind.localeCompare(right.kind) ||
    left.resource.localeCompare(right.resource) ||
    left.file.localeCompare(right.file) ||
    left.line - right.line
  );
}

export function collectProjectAccess(root = process.cwd(), sourceRoots = DEFAULT_SOURCE_ROOTS) {
  if (!Array.isArray(sourceRoots) || sourceRoots.length === 0) {
    throw new Error("Core platform sourceRoots deve ser uma lista nao vazia");
  }
  const files = [];
  for (const sourceRoot of sourceRoots) {
    if (
      typeof sourceRoot !== "string" ||
      sourceRoot.length === 0 ||
      path.isAbsolute(sourceRoot) ||
      sourceRoot.split(/[\\/]/).includes("..")
    ) {
      throw new Error(
        `Core platform sourceRoot invalido: ${JSON.stringify(sourceRoot)}`,
      );
    }
    const before = files.length;
    walk(path.join(root, sourceRoot), root, files);
    if (files.length === before) {
      throw new Error(
        `Core platform sourceRoot sem arquivos de codigo: ${sourceRoot}`,
      );
    }
  }

  // Sem pre-filtro por regex: grafias como db["from"](...), db.from?.(...)
  // ou comentario entre "." e o metodo escapavam do scan inteiro.
  return [...new Set(files)]
    .sort((left, right) => left.localeCompare(right))
    .flatMap((absolutePath) => {
      const relativePath = relativeTo(root, absolutePath);
      const sourceText = fs.readFileSync(absolutePath, "utf8");
      return analyzeSourceText(sourceText, relativePath);
    })
    .sort(compareRecords);
}

export function groupAccessCounts(records) {
  const grouped = new Map();
  for (const record of records) {
    const key = `${record.kind}|${record.resource}|${record.access}|${record.file}`;
    const current = grouped.get(key) ?? {
      kind: record.kind,
      resource: record.resource,
      access: record.access,
      file: record.file,
      count: 0,
      lines: [],
      details: [],
    };
    current.count += 1;
    current.lines.push(record.line);
    if (record.detail && !current.details.includes(record.detail)) {
      current.details.push(record.detail);
    }
    grouped.set(key, current);
  }

  return [...grouped.values()].sort(
    (left, right) =>
      left.kind.localeCompare(right.kind) ||
      left.resource.localeCompare(right.resource) ||
      left.access.localeCompare(right.access) ||
      left.file.localeCompare(right.file),
  );
}
