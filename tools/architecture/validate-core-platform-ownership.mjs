import fs from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import {
  collectProjectAccess,
  groupAccessCounts,
} from "./core-platform/access-analyzer.mjs";

// Raiz = repositorio do proprio script, nunca o cwd: rodar de outra pasta
// escaneava a arvore errada e podia aprovar sem olhar o projeto.
const ROOT = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "..",
  "..",
);
function defaultManifestPath(root) {
  return path.join(root, "docs", "architecture", "core-platform-ownership.json");
}
function defaultAccountExportAuthorityPath(root) {
  return path.join(
    root,
    "docs",
    "architecture",
    "core-platform-account-export-authority.json",
  );
}
const ACCOUNT_EXPORT_CALLER = "supabase/functions/user-export-data/index.ts";
const ACCOUNT_EXPORT_ROLE = "account-export";
const BASELINE_KINDS = new Set([
  "channel",
  "dynamic-channel",
  "storage",
  "dynamic-storage",
  "dynamic-table",
  "dynamic-rpc",
  "legacy-interaction-import",
  "feed-service-alias",
]);

const KNOWN_KINDS = new Set(["table", "rpc", ...BASELINE_KINDS]);
const CALLSITE_ENTRY_KEYS = new Set(["path", "maxCalls", "role"]);

function normalize(filePath) {
  return filePath.replace(/\\/g, "/");
}

function callsiteKey(callsite) {
  return [
    callsite.kind,
    callsite.resource,
    callsite.access,
    callsite.path ?? callsite.file,
  ].join("|");
}

function toBaselineEntry(group) {
  return {
    kind: group.kind,
    resource: group.resource,
    access: group.access,
    path: group.file,
    maxCalls: group.count,
    ...(group.details.length > 0 ? { details: [...group.details].sort() } : {}),
  };
}

export function buildIncrementalBaseline(groupedRecords) {
  return groupedRecords
    .filter((record) => BASELINE_KINDS.has(record.kind))
    .map(toBaselineEntry)
    .sort((left, right) => callsiteKey(left).localeCompare(callsiteKey(right)));
}

function accountExportReaderCallsites(authority) {
  return (authority.controlledTableReaders ?? []).map((table) => ({
    kind: "table",
    resource: table,
    access: "read",
    path: authority.caller,
    maxCalls: 1,
    role: authority.role,
  }));
}

function declaredCallsite(kind, resource, access, entry) {
  // Campos explicitos: um entry com kind/resource/access proprios nao pode
  // sobrescrever a regra (writer virando reader no manifest).
  return {
    kind,
    resource,
    access,
    path: entry?.path,
    maxCalls: entry?.maxCalls,
    ...(entry?.role !== undefined ? { role: entry.role } : {}),
  };
}

function tableRuleCallsites(rule, accountExportAuthority) {
  const readers = (rule.allowedReaders ?? []).map((entry) =>
    declaredCallsite("table", rule.name, "read", entry),
  );
  const writers = (rule.allowedWriters ?? []).map((entry) =>
    declaredCallsite("table", rule.name, "write", entry),
  );
  const accountExportReaders = accountExportReaderCallsites(
    accountExportAuthority,
  ).filter((entry) => entry.resource === rule.name);
  return [...readers, ...accountExportReaders, ...writers];
}

function rpcRuleCallsites(rule) {
  return (rule.allowedCallers ?? []).map((entry) =>
    declaredCallsite("rpc", rule.name, "execute", entry),
  );
}

function validateCallsiteSet({ actual, expected, label, enforceDetails = false }) {
  const violations = [];
  const improvements = [];
  const expectedByKey = new Map();

  for (const entry of expected) {
    const key = callsiteKey(entry);
    if (expectedByKey.has(key)) {
      violations.push(`${label}: entrada duplicada no manifest: ${key}`);
      continue;
    }
    if (!Number.isInteger(entry.maxCalls) || entry.maxCalls < 1) {
      violations.push(`${label}: maxCalls invalido em ${key}`);
      continue;
    }
    expectedByKey.set(key, entry);
  }

  const actualByKey = new Map(
    actual.map((entry) => [callsiteKey(entry), entry]),
  );
  for (const entry of actual) {
    const key = callsiteKey(entry);
    const allowance = expectedByKey.get(key);
    if (!allowance) {
      violations.push(
        `${label}: novo acesso nao autorizado: ${key} (${entry.count} chamada(s))`,
      );
      continue;
    }
    if (enforceDetails) {
      const expectedDetails = [...(allowance.details ?? [])].sort();
      const actualDetails = [...(entry.details ?? [])].sort();
      if (JSON.stringify(expectedDetails) !== JSON.stringify(actualDetails)) {
        violations.push(
          `${label}: ${key} mudou os detalhes dinamicos de ${JSON.stringify(expectedDetails)} para ${JSON.stringify(actualDetails)}`,
        );
      }
    }
    if (entry.count > allowance.maxCalls) {
      violations.push(
        `${label}: ${key} aumentou de ${allowance.maxCalls} para ${entry.count} chamada(s)`,
      );
    } else if (entry.count < allowance.maxCalls) {
      improvements.push(
        `${label}: ${key} reduziu de ${allowance.maxCalls} para ${entry.count} chamada(s)`,
      );
    }
  }

  for (const [key, allowance] of expectedByKey) {
    if (!actualByKey.has(key)) {
      improvements.push(
        `${label}: acesso legado removido: ${key} (${allowance.maxCalls})`,
      );
    }
  }

  return { violations, improvements };
}

function validateAccountExportAuthority(authority, manifest, root) {
  const violations = [];
  if (!authority || typeof authority !== "object" || Array.isArray(authority)) {
    return ["Account export authority deve ser um objeto"];
  }
  if (authority.schemaVersion !== 1) {
    violations.push("Account export authority schemaVersion deve ser 1");
  }
  if (authority.caller !== ACCOUNT_EXPORT_CALLER) {
    violations.push(
      `Account export authority caller deve ser ${ACCOUNT_EXPORT_CALLER}`,
    );
  }
  if (authority.role !== ACCOUNT_EXPORT_ROLE) {
    violations.push(
      `Account export authority role deve ser ${ACCOUNT_EXPORT_ROLE}`,
    );
  }
  if (
    typeof authority.rationale !== "string" ||
    authority.rationale.trim().length === 0
  ) {
    violations.push("Account export authority rationale deve ser nao vazio");
  }
  if (
    !Array.isArray(authority.controlledTableReaders) ||
    authority.controlledTableReaders.length === 0
  ) {
    violations.push(
      "Account export authority controlledTableReaders deve ser uma lista nao vazia",
    );
    return violations;
  }

  const callerPath = authority.caller;
  if (path.isAbsolute(callerPath) || !fs.existsSync(path.join(root, callerPath))) {
    violations.push(`Account export authority caller invalido: ${callerPath}`);
  }

  const controlledNames = new Set(
    (manifest.controlledTables ?? []).map((rule) => rule.name),
  );
  const seen = new Set();
  for (const table of authority.controlledTableReaders) {
    if (typeof table !== "string" || table.length === 0) {
      violations.push("Account export authority possui tabela invalida");
      continue;
    }
    if (seen.has(table)) {
      violations.push(`Account export authority possui tabela duplicada: ${table}`);
      continue;
    }
    seen.add(table);
    if (!controlledNames.has(table)) {
      violations.push(
        `Account export authority referencia tabela fora de controlledTables: ${table}`,
      );
    }
  }

  const directAccountExportReaders = (manifest.controlledTables ?? [])
    .flatMap((rule) =>
      (rule.allowedReaders ?? [])
        .filter((entry) => entry.path === ACCOUNT_EXPORT_CALLER)
        .map(() => rule.name),
    );
  for (const table of authority.controlledTableReaders) {
    if (directAccountExportReaders.includes(table)) {
      violations.push(
        `Account export authority duplica reader ja declarado no manifest principal: ${table}`,
      );
    }
  }

  return violations;
}

function validateDeclaredEntries(rule, fields, violations) {
  for (const field of fields) {
    const entries = rule[field];
    if (entries === undefined) continue;
    if (!Array.isArray(entries)) {
      violations.push(`${rule.name}: ${field} deve ser uma lista`);
      continue;
    }
    for (const entry of entries) {
      if (!entry || typeof entry !== "object" || Array.isArray(entry)) {
        violations.push(`${rule.name}: ${field} possui entry invalido`);
        continue;
      }
      for (const key of Object.keys(entry)) {
        if (!CALLSITE_ENTRY_KEYS.has(key)) {
          violations.push(
            `${rule.name}: ${field} possui chave nao permitida "${key}" (kind/resource/access vem da regra)`,
          );
        }
      }
      if (
        entry.role !== undefined &&
        (typeof entry.role !== "string" || entry.role.trim().length === 0)
      ) {
        violations.push(`${rule.name}: ${field} possui role invalido`);
      }
    }
  }
}

function validateManifestShape(manifest, accountExportAuthority, root) {
  const violations = [];
  if (manifest.schemaVersion !== 1) {
    violations.push("schemaVersion deve ser 1");
  }
  if (
    !Array.isArray(manifest.sourceRoots) ||
    manifest.sourceRoots.length === 0
  ) {
    violations.push("sourceRoots deve ser uma lista nao vazia");
  } else {
    const seenRoots = new Set();
    for (const sourceRoot of manifest.sourceRoots) {
      if (
        typeof sourceRoot !== "string" ||
        sourceRoot.length === 0 ||
        path.isAbsolute(sourceRoot) ||
        sourceRoot.split(/[\\/]/).includes("..")
      ) {
        violations.push(`sourceRoot invalido: ${JSON.stringify(sourceRoot)}`);
        continue;
      }
      if (seenRoots.has(sourceRoot)) {
        violations.push(`sourceRoot duplicado: ${sourceRoot}`);
        continue;
      }
      seenRoots.add(sourceRoot);
      const absolute = path.join(root, sourceRoot);
      let stat = null;
      try {
        stat = fs.lstatSync(absolute);
      } catch {
        stat = null;
      }
      if (!stat || stat.isSymbolicLink() || !stat.isDirectory()) {
        violations.push(
          `sourceRoot nao e um diretorio real do repositorio: ${sourceRoot}`,
        );
      }
    }
  }
  if (!Array.isArray(manifest.controlledTables)) {
    violations.push("controlledTables deve ser uma lista");
  }
  if (!Array.isArray(manifest.controlledRpcs)) {
    violations.push("controlledRpcs deve ser uma lista");
  }
  if (
    (manifest.controlledTables?.length ?? 0) === 0 &&
    (manifest.controlledRpcs?.length ?? 0) === 0
  ) {
    violations.push(
      "controlledTables e controlledRpcs vazios: manifest sem regra aprovaria qualquer acesso",
    );
  }
  if (!Array.isArray(manifest.incrementalBaseline)) {
    violations.push("incrementalBaseline deve ser uma lista");
  }

  const names = new Set();
  for (const rule of manifest.controlledTables ?? []) {
    if (!rule.name || names.has(`table:${rule.name}`)) {
      violations.push(
        `controlledTables possui nome ausente/duplicado: ${rule.name ?? "<missing>"}`,
      );
    }
    names.add(`table:${rule.name}`);
    if (!rule.currentOwner || !rule.targetOwner || !rule.status) {
      violations.push(
        `Tabela ${rule.name}: currentOwner, targetOwner e status sao obrigatorios`,
      );
    }
    if (rule.status !== "canonical" && !rule.finding) {
      violations.push(`Tabela ${rule.name}: recurso em migracao exige finding`);
    }
    validateDeclaredEntries(rule, ["allowedReaders", "allowedWriters"], violations);
  }

  for (const rule of manifest.controlledRpcs ?? []) {
    if (!rule.name || names.has(`rpc:${rule.name}`)) {
      violations.push(
        `controlledRpcs possui nome ausente/duplicado: ${rule.name ?? "<missing>"}`,
      );
    }
    names.add(`rpc:${rule.name}`);
    if (!rule.currentOwner || !rule.targetOwner || !rule.status) {
      violations.push(
        `RPC ${rule.name}: currentOwner, targetOwner e status sao obrigatorios`,
      );
    }
    if (rule.status !== "canonical" && !rule.finding) {
      violations.push(`RPC ${rule.name}: recurso em migracao exige finding`);
    }
    validateDeclaredEntries(rule, ["allowedCallers"], violations);
  }

  violations.push(
    ...validateAccountExportAuthority(accountExportAuthority, manifest, root),
  );

  for (const entry of manifest.incrementalBaseline ?? []) {
    if (!entry || typeof entry !== "object" || Array.isArray(entry)) {
      violations.push("incrementalBaseline possui entry invalido");
      continue;
    }
    if (!BASELINE_KINDS.has(entry.kind)) {
      violations.push(
        `incrementalBaseline possui kind fora do baseline: ${JSON.stringify(entry.kind)}`,
      );
    }
    if (
      typeof entry.resource !== "string" ||
      entry.resource.length === 0 ||
      typeof entry.access !== "string" ||
      entry.access.length === 0 ||
      [entry.kind, entry.resource, entry.access, entry.path].some(
        (value) => typeof value === "string" && value.includes("|"),
      )
    ) {
      violations.push(
        `incrementalBaseline possui resource/access invalido: ${JSON.stringify(entry)}`,
      );
    }
    if (
      entry.details !== undefined &&
      (!Array.isArray(entry.details) ||
        entry.details.some(
          (detail) => typeof detail !== "string" || detail.length === 0,
        ) ||
        new Set(entry.details).size !== entry.details.length)
    ) {
      violations.push(
        `incrementalBaseline possui details invalidos: ${entry.path}`,
      );
    }
  }

  const declaredCallsites = [
    ...(manifest.controlledTables ?? []).flatMap((rule) =>
      tableRuleCallsites(rule, accountExportAuthority)
    ),
    ...(manifest.controlledRpcs ?? []).flatMap(rpcRuleCallsites),
    ...(manifest.incrementalBaseline ?? []),
  ];
  for (const callsite of declaredCallsites) {
    if (
      !callsite.path ||
      typeof callsite.path !== "string" ||
      path.isAbsolute(callsite.path) ||
      callsite.path.split(/[\\/]/).includes("..")
    ) {
      violations.push(
        `Caminho deve ser relativo ao repositorio: ${callsite.path ?? "<missing>"}`,
      );
      continue;
    }
    let stat = null;
    try {
      stat = fs.lstatSync(path.join(root, callsite.path));
    } catch {
      stat = null;
    }
    if (!stat) {
      violations.push(`Caminho declarado nao existe: ${callsite.path}`);
    } else if (stat.isSymbolicLink() || !stat.isFile()) {
      violations.push(
        `Caminho declarado deve ser arquivo real: ${callsite.path}`,
      );
    }
  }

  return violations;
}

export function validateManifestAgainstRecords(
  manifest,
  groupedRecords,
  root = ROOT,
  accountExportAuthority = readJsonFile(defaultAccountExportAuthorityPath(root), root),
) {
  if (!manifest || typeof manifest !== "object" || Array.isArray(manifest)) {
    return { violations: ["Manifest deve ser um objeto"], improvements: [] };
  }
  const violations = validateManifestShape(
    manifest,
    accountExportAuthority,
    root,
  );
  const improvements = [];
  for (const record of groupedRecords) {
    if (!KNOWN_KINDS.has(record.kind)) {
      violations.push(
        `kind de acesso desconhecido nao pode passar sem regra: ${record.kind} em ${record.file}`,
      );
    }
  }

  for (const rule of manifest.controlledTables ?? []) {
    const actual = groupedRecords.filter(
      (record) => record.kind === "table" && record.resource === rule.name,
    );
    const result = validateCallsiteSet({
      actual,
      expected: tableRuleCallsites(rule, accountExportAuthority),
      label: `table:${rule.name}`,
    });
    violations.push(...result.violations);
    improvements.push(...result.improvements);
  }

  for (const rule of manifest.controlledRpcs ?? []) {
    const actual = groupedRecords.filter(
      (record) => record.kind === "rpc" && record.resource === rule.name,
    );
    const result = validateCallsiteSet({
      actual,
      expected: rpcRuleCallsites(rule),
      label: `rpc:${rule.name}`,
    });
    violations.push(...result.violations);
    improvements.push(...result.improvements);
  }

  const baselineResult = validateCallsiteSet({
    actual: groupedRecords.filter((record) => BASELINE_KINDS.has(record.kind)),
    expected: manifest.incrementalBaseline ?? [],
    label: "incremental-baseline",
    enforceDetails: true,
  });
  violations.push(...baselineResult.violations);
  improvements.push(...baselineResult.improvements);

  return { violations, improvements };
}

function readJsonFile(filePath, root = ROOT) {
  let stat = null;
  try {
    stat = fs.lstatSync(filePath);
  } catch {
    stat = null;
  }
  if (!stat || stat.isSymbolicLink() || !stat.isFile()) {
    throw new Error(
      `Arquivo nao encontrado ou nao e arquivo real: ${normalize(path.relative(root, filePath))}`,
    );
  }
  return JSON.parse(fs.readFileSync(filePath, "utf8"));
}

function writeManifest(manifestPath, manifest) {
  fs.writeFileSync(
    manifestPath,
    `${JSON.stringify(manifest, null, 2)}\n`,
    "utf8",
  );
}

function printList(title, items, writer = console.log) {
  if (items.length === 0) return;
  writer(`${title}: ${items.length}`);
  for (const item of items.slice(0, 40)) writer(`- ${item}`);
  if (items.length > 40) writer(`- ... e mais ${items.length - 40}`);
}

export function main(argv = process.argv.slice(2)) {
  const knownFlags = new Set(["--json", "--accept-current-baseline"]);
  const knownPrefixes = ["--manifest=", "--account-export-authority=", "--root="];
  for (const argument of argv) {
    if (
      !knownFlags.has(argument) &&
      !knownPrefixes.some((prefix) => argument.startsWith(prefix))
    ) {
      throw new Error(`Argumento desconhecido: ${argument}`);
    }
  }
  const valueOf = (prefix) => {
    const matches = argv.filter((argument) => argument.startsWith(prefix));
    if (matches.length > 1) {
      throw new Error(`Argumento repetido: ${prefix}`);
    }
    return matches[0]?.slice(prefix.length);
  };
  const rootArgument = valueOf("--root=");
  const root = rootArgument ? path.resolve(rootArgument) : ROOT;
  const jsonOutput = argv.includes("--json");
  const acceptCurrentBaseline = argv.includes("--accept-current-baseline");
  const manifestArgument = valueOf("--manifest=");
  const authorityArgument = valueOf("--account-export-authority=");
  const manifestPath = manifestArgument
    ? path.resolve(root, manifestArgument)
    : defaultManifestPath(root);
  const accountExportAuthorityPath = authorityArgument
    ? path.resolve(root, authorityArgument)
    : defaultAccountExportAuthorityPath(root);
  const manifest = readJsonFile(manifestPath, root);
  const accountExportAuthority = readJsonFile(
    accountExportAuthorityPath,
    root,
  );
  if (!manifest || typeof manifest !== "object" || Array.isArray(manifest)) {
    throw new Error("Manifest deve ser um objeto");
  }
  const groupedRecords = groupAccessCounts(
    collectProjectAccess(root, manifest.sourceRoots),
  );

  if (acceptCurrentBaseline) {
    manifest.incrementalBaseline = buildIncrementalBaseline(groupedRecords);
    manifest.updatedAt = new Date().toISOString().slice(0, 10);
    writeManifest(manifestPath, manifest);
    console.log(
      `Baseline aceito em ${normalize(path.relative(root, manifestPath))}: ${manifest.incrementalBaseline.length} callsites.`,
    );
    return;
  }

  const result = validateManifestAgainstRecords(
    manifest,
    groupedRecords,
    root,
    accountExportAuthority,
  );
  if (jsonOutput) {
    console.log(
      JSON.stringify(
        {
          controlledTables: manifest.controlledTables?.length ?? 0,
          controlledRpcs: manifest.controlledRpcs?.length ?? 0,
          accountExportControlledReaders:
            accountExportAuthority.controlledTableReaders?.length ?? 0,
          baselineCallsites: manifest.incrementalBaseline?.length ?? 0,
          ...result,
        },
        null,
        2,
      ),
    );
  } else {
    console.log(
      `Core Platform ownership: ${manifest.controlledTables?.length ?? 0} tabela(s), ${manifest.controlledRpcs?.length ?? 0} RPC(s), ${accountExportAuthority.controlledTableReaders?.length ?? 0} account-export reader(s), ${manifest.incrementalBaseline?.length ?? 0} callsite(s) incrementais.`,
    );
    printList(
      "Melhorias detectadas; reduza o baseline no mesmo PR",
      result.improvements,
    );
    printList("Violacoes bloqueantes", result.violations, console.error);
  }

  if (result.violations.length > 0) process.exit(1);
  console.log("Core Platform ownership validado.");
}

if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(process.argv[1]).href
) {
  try {
    main();
  } catch (error) {
    console.error(
      `Core Platform ownership falhou: ${error instanceof Error ? error.message : String(error)}`,
    );
    process.exit(1);
  }
}
