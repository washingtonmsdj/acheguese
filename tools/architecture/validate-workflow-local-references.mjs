#!/usr/bin/env node

import {
  existsSync,
  lstatSync,
  readFileSync,
  readdirSync,
  realpathSync,
  statSync,
} from "node:fs";
import { dirname, isAbsolute, join, relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";

// Fail-closed: a raiz e a do repositorio que contem este validador
// (tools/architecture/../../), nunca process.cwd() — rodar de outro
// diretorio nao pode validar outro checkout e sair verde. O argumento
// opcional existe so para fixture de teste apontar uma raiz explicita.
const SCRIPT_ROOT = resolve(
  dirname(fileURLToPath(import.meta.url)),
  "..",
  "..",
);
const ROOT = process.argv[2] ? resolve(process.argv[2]) : SCRIPT_ROOT;
const WORKFLOWS_DIR = join(ROOT, ".github", "workflows");
const PACKAGE_JSON_PATH = join(ROOT, "package.json");

const WORKFLOW_FILE_RE = /\.ya?ml$/i;
// Diretorios first-party e extensoes executaveis/config: ref morta em
// .github/** ou .py/.yml/.yaml/.html nao pode escapar do gate.
const LOCAL_FILE_RE =
  /(?:^|[\s"'`(&=[{])((?:\.{1,2}[\\/])?(?:(?:\.github|tools|scripts|src|tests|supabase|api|public|docs|eslint-rules)[\\/][A-Za-z0-9_.@()\\/-]+?\.(?:ps1|mjs|cjs|js|jsx|ts|tsx|sh|py|sql|json|toml|ya?ml|md|html|css)))(?=$|[\s"'`),;|&<>])/gim;
const ACTION_FILE_RE = /^action\.ya?ml$/i;
const HASH_FILES_RE = /\bhashFiles\(([^)]*)\)/g;
const QUOTED_RE = /["']([^"']+)["']/g;
const CACHE_DEPENDENCY_PATH_RE = /cache-dependency-path:\s*(.+)$/gm;
// Aspas no script, flag antes/depois do run e run-script sao formas
// validas de invocar script; nenhuma pode esconder script inexistente.
// Continuacao de linha (bash "\" / PowerShell "`") e juntada antes.
const NPM_RUN_RE =
  /\bnpm(?:\.cmd|\.ps1)?\s+(?:(?:--silent|-s|--quiet|-q|--no-progress|--no-color)\s+|--(?:prefix|loglevel|cache|userconfig|globalconfig)\s+\S+\s+|--[a-z][a-z-]*=\S+\s+)*(?:run|run-script)\s+(?:(?:--silent|-s|--if-present|--ignore-scripts|--foreground-scripts|--no-progress)\s+)*["']?([A-Za-z0-9][A-Za-z0-9:._-]*)["']?/g;
const POWERSHELL_NPM_ARRAY_RE =
  /@\(\s*["'](?:run|run-script)["']\s*,\s*["']([A-Za-z0-9][A-Za-z0-9:._-]*)["']/g;
const LOCAL_ACTION_RE = /\buses:\s*["']?(\.{1,2}\/[A-Za-z0-9_.@/-]+)["']?/g;

function normalizeLocalReference(value) {
  return value
    .trim()
    .replace(/^\.[\\/]/, "")
    .replaceAll("\\", "/");
}

function escapesRoot(absolutePath) {
  const rel = relative(ROOT, absolutePath);
  return rel === ".." || rel.startsWith(`..${sep}`) || isAbsolute(rel);
}

// Symlink apontando para fora da raiz tambem e escape: o alvo real
// precisa continuar dentro do repositorio.
function realPathEscapesRoot(absolutePath) {
  try {
    const realRoot = realpathSync(ROOT);
    const rel = relative(realRoot, realpathSync(absolutePath));
    return rel === ".." || rel.startsWith(`..${sep}`) || isAbsolute(rel);
  } catch {
    return true;
  }
}

function workflowFiles() {
  if (!existsSync(WORKFLOWS_DIR)) {
    throw new Error(".github/workflows is missing");
  }
  if (lstatSync(WORKFLOWS_DIR).isSymbolicLink()) {
    throw new Error(".github/workflows is a symlink; refusing to follow it");
  }
  if (!statSync(WORKFLOWS_DIR).isDirectory()) {
    throw new Error(".github/workflows is not a directory");
  }

  const files = [];
  const violations = [];
  for (const entry of readdirSync(WORKFLOWS_DIR, { withFileTypes: true })) {
    if (!WORKFLOW_FILE_RE.test(entry.name)) continue;
    // Workflow symlink/nao-regular era ignorado em silencio (verde
    // falso): agora reprova em vez de sumir da contagem.
    if (entry.isSymbolicLink() || !entry.isFile()) {
      violations.push(
        `.github/workflows/${entry.name}: workflow entry is a symlink or not a regular file`,
      );
      continue;
    }
    files.push(join(WORKFLOWS_DIR, entry.name));
  }

  // Composite actions locais executam run:/uses: igual a workflow (312B).
  const actionsDir = join(ROOT, ".github", "actions");
  if (existsSync(actionsDir)) {
    const visited = new Set();
    const walk = (dir) => {
      let real;
      try {
        real = realpathSync(dir);
      } catch {
        violations.push(
          `${relative(ROOT, dir).replaceAll("\\", "/")}: local action directory is unreadable`,
        );
        return;
      }
      if (visited.has(real)) return;
      visited.add(real);
      let entries;
      try {
        entries = readdirSync(dir).sort();
      } catch {
        violations.push(
          `${relative(ROOT, dir).replaceAll("\\", "/")}: local action directory is unreadable`,
        );
        return;
      }
      for (const entry of entries) {
        const absolutePath = join(dir, entry);
        let stats;
        try {
          stats = statSync(absolutePath);
        } catch {
          if (ACTION_FILE_RE.test(entry)) {
            violations.push(
              `${relative(ROOT, absolutePath).replaceAll("\\", "/")}: local action entry is not a regular file`,
            );
          }
          continue;
        }
        if (stats.isDirectory()) walk(absolutePath);
        else if (ACTION_FILE_RE.test(entry)) {
          if (stats.isFile()) files.push(absolutePath);
          else {
            violations.push(
              `${relative(ROOT, absolutePath).replaceAll("\\", "/")}: local action entry is not a regular file`,
            );
          }
        }
      }
    };
    walk(actionsDir);
  }

  if (files.length === 0 && violations.length === 0) {
    throw new Error(
      "no workflows found in .github/workflows; refusing to pass with 0 workflows",
    );
  }
  return { files: files.sort(), violations };
}

function collectMatches(text, regex, group = 1) {
  regex.lastIndex = 0;
  return [...text.matchAll(regex)].map((match) => match[group]);
}

// Linha cujo primeiro conteudo e "#" e comentario YAML (ou shell dentro
// de run:): ref citada ali nao e executada e nao pode reprovar o gate.
// Comentario inline nao e removido: truncar em " #" esconderia refs
// reais depois de strings contendo "#".
function scannableSource(source) {
  return source
    .split(/\r?\n/)
    .filter((line) => !/^\s*#/.test(line))
    .join("\n")
    .replace(/\\[ \t]*\r?\n/g, " ")
    .replace(/`[ \t]*\r?\n/g, " ");
}

function literalPathRefs(source) {
  const refs = new Set();
  for (const args of collectMatches(source, HASH_FILES_RE)) {
    for (const quoted of collectMatches(args, QUOTED_RE)) refs.add(quoted);
  }
  for (const rawLine of collectMatches(source, CACHE_DEPENDENCY_PATH_RE)) {
    const value = rawLine.trim().replace(/^["']|["']$/g, "");
    if (value && value !== "|" && value !== ">") refs.add(value);
  }
  return [...refs].filter(
    (ref) => ref && !/[*?[{]/.test(ref) && !ref.includes("${{"),
  );
}

function collectWorkflowContract(filePath, packageScripts) {
  const source = scannableSource(readFileSync(filePath, "utf8"));
  const workflow = relative(ROOT, filePath).replaceAll("\\", "/");
  const violations = [];

  const localFiles = new Set(
    collectMatches(source, LOCAL_FILE_RE).map(normalizeLocalReference),
  );
  const localActions = new Set(
    collectMatches(source, LOCAL_ACTION_RE).map(normalizeLocalReference),
  );
  const npmScripts = new Set([
    ...collectMatches(source, NPM_RUN_RE),
    ...collectMatches(source, POWERSHELL_NPM_ARRAY_RE),
  ]);

  for (const localFile of localFiles) {
    if (localFile.startsWith("scripts/")) {
      violations.push(
        `${workflow}: retired root scripts/** reference is forbidden: ${localFile}`,
      );
      continue;
    }

    const absolutePath = resolve(ROOT, localFile);
    if (escapesRoot(absolutePath)) {
      violations.push(
        `${workflow}: local file reference escapes repository root: ${localFile}`,
      );
      continue;
    }
    if (!existsSync(absolutePath) || !statSync(absolutePath).isFile()) {
      violations.push(
        `${workflow}: local file reference does not exist: ${localFile}`,
      );
    } else if (realPathEscapesRoot(absolutePath)) {
      violations.push(
        `${workflow}: local file reference escapes repository root via symlink: ${localFile}`,
      );
    }
  }

  for (const ref of literalPathRefs(source)) {
    const normalized = normalizeLocalReference(ref);
    const absolutePath = resolve(ROOT, normalized);
    if (escapesRoot(absolutePath)) {
      violations.push(
        `${workflow}: literal path reference escapes repository root: ${ref}`,
      );
    } else if (!existsSync(absolutePath) || !statSync(absolutePath).isFile()) {
      violations.push(
        `${workflow}: literal path reference does not exist: ${ref}`,
      );
    } else if (realPathEscapesRoot(absolutePath)) {
      violations.push(
        `${workflow}: literal path reference escapes repository root via symlink: ${ref}`,
      );
    }
  }

  for (const localAction of localActions) {
    const absolutePath = resolve(ROOT, localAction);
    if (escapesRoot(absolutePath)) {
      violations.push(
        `${workflow}: local action reference escapes repository root: ${localAction}`,
      );
      continue;
    }
    // Existir nao basta: action local exige diretorio com
    // action.yml/action.yaml; dir vazio ou arquivo reprova.
    if (WORKFLOW_FILE_RE.test(localAction)) {
      if (!existsSync(absolutePath) || !statSync(absolutePath).isFile()) {
        violations.push(
          `${workflow}: local action reference does not exist: ${localAction}`,
        );
      } else if (realPathEscapesRoot(absolutePath)) {
        violations.push(
          `${workflow}: local action reference escapes repository root via symlink: ${localAction}`,
        );
      }
      continue;
    }
    const hasActionFile =
      existsSync(absolutePath) &&
      statSync(absolutePath).isDirectory() &&
      ["action.yml", "action.yaml"].some((name) => {
        const candidate = join(absolutePath, name);
        return existsSync(candidate) && statSync(candidate).isFile();
      });
    if (!hasActionFile) {
      violations.push(
        `${workflow}: local action reference has no action.yml/action.yaml: ${localAction}`,
      );
    } else if (realPathEscapesRoot(absolutePath)) {
      violations.push(
        `${workflow}: local action reference escapes repository root via symlink: ${localAction}`,
      );
    }
  }

  for (const script of npmScripts) {
    if (!Object.hasOwn(packageScripts, script)) {
      violations.push(
        `${workflow}: npm script reference does not exist in package.json: ${script}`,
      );
    }
  }

  return {
    workflow,
    localFiles: localFiles.size,
    localActions: localActions.size,
    npmScripts: npmScripts.size,
    violations,
  };
}

function main() {
  if (!existsSync(PACKAGE_JSON_PATH)) {
    throw new Error(`package.json is missing at repository root: ${ROOT}`);
  }
  let pkg;
  try {
    pkg = JSON.parse(readFileSync(PACKAGE_JSON_PATH, "utf8"));
  } catch {
    throw new Error("package.json is missing or invalid JSON; refusing to pass");
  }
  const packageScripts = pkg?.scripts;
  if (
    !packageScripts ||
    typeof packageScripts !== "object" ||
    Array.isArray(packageScripts) ||
    Object.keys(packageScripts).length === 0 ||
    Object.values(packageScripts).some((value) => typeof value !== "string")
  ) {
    throw new Error(
      "package.json must declare a non-empty scripts object of strings; refusing to pass",
    );
  }

  const { files, violations: entryViolations } = workflowFiles();
  const reports = files.map((filePath) =>
    collectWorkflowContract(filePath, packageScripts),
  );
  const violations = [
    ...entryViolations,
    ...reports.flatMap((report) => report.violations),
  ];

  const totals = reports.reduce(
    (acc, report) => ({
      localFiles: acc.localFiles + report.localFiles,
      localActions: acc.localActions + report.localActions,
      npmScripts: acc.npmScripts + report.npmScripts,
    }),
    { localFiles: 0, localActions: 0, npmScripts: 0 },
  );
  if (totals.localFiles + totals.localActions + totals.npmScripts === 0) {
    violations.push(
      "no local file, local action, or npm script references collected from workflows; refusing to approve an empty scan",
    );
  }

  if (violations.length > 0) {
    console.error("Workflow local-reference validation failed:");
    for (const violation of violations.sort()) {
      console.error(`- ${violation}`);
    }
    process.exit(1);
  }

  const compositeActions = reports.filter((report) =>
    report.workflow.startsWith(".github/actions/"),
  ).length;
  console.log(
    `Workflow local references valid: ${reports.length - compositeActions} workflows, ` +
      (compositeActions > 0 ? `${compositeActions} composite actions, ` : "") +
      `${totals.localFiles} file refs, ${totals.localActions} local actions, ` +
      `${totals.npmScripts} npm script refs.`,
  );
}

main();
