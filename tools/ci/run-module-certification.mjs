#!/usr/bin/env node
// Gate de certificacao por modulo ativo (#50 T5), sem workflow novo:
// um job existente chama `npm run test:certify:modules -- --changed <arquivos>`
// (ou CHANGED_FILES separado por \n) e so os modulos tocados rodam suas specs.
// --all roda os 4 modulos; --dry-run so imprime a selecao.
//
// Fail-closed (onda 310B): entrada que o gate nao entende NUNCA vira
// "nenhum modulo tocado" (verde falso). Paths sao normalizados para
// repo-relativo (./, absoluto dentro do repo, aspas, barra invertida);
// absoluto fora do repo, `..`, flag desconhecida e manifest invalido
// reprovam com exit 2. Tocar uma spec de certificacao seleciona o modulo
// dono, e tocar o proprio gate/manifest certifica todos.
import { readFileSync, existsSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { isAbsolute, relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";

const GATE_FILES = new Set([
  "tools/ci/run-module-certification.mjs",
  "tools/ci/module-certification.manifest.json",
]);

export function validateManifest(manifest) {
  const modules = manifest?.modules;
  if (!Array.isArray(modules) || modules.length === 0) {
    throw new Error("manifest sem modules: gate nao pode certificar nada");
  }
  const ids = new Set();
  for (const mod of modules) {
    if (!mod?.id || ids.has(mod.id)) throw new Error(`manifest: id ausente/duplicado (${mod?.id})`);
    ids.add(mod.id);
    for (const field of ["paths", "specs"]) {
      const values = mod[field];
      if (!Array.isArray(values) || values.length === 0 || values.some((v) => typeof v !== "string" || !v.trim())) {
        throw new Error(`manifest: ${mod.id}.${field} vazio/invalido`);
      }
      if (new Set(values).size !== values.length) throw new Error(`manifest: ${mod.id}.${field} duplicado`);
    }
  }
  return modules;
}

// Normaliza um path alterado para repo-relativo POSIX ou lanca.
export function normalizeChangedPath(raw, cwd = process.cwd()) {
  let value = String(raw).trim().replaceAll("\\", "/");
  if (/^[a-zA-Z]:\//.test(value)) {
    const cwdPosix = resolve(cwd).replaceAll("\\", "/");
    if (value.toLowerCase().startsWith(`${cwdPosix.toLowerCase()}/`)) {
      value = value.slice(cwdPosix.length + 1);
    } else {
      throw new Error(`arquivo alterado fora do repo: ${raw}`);
    }
  }
  if (value.length >= 2 && value.startsWith('"') && value.endsWith('"')) value = value.slice(1, -1);
  if (isAbsolute(value)) {
    const rel = relative(resolve(cwd), resolve(value)).split(sep).join("/");
    if (!rel || rel.startsWith("../") || rel === ".." || isAbsolute(rel)) {
      throw new Error(`arquivo alterado fora do repo: ${raw}`);
    }
    value = rel;
  }
  while (value.startsWith("./")) value = value.slice(2);
  const segments = value.split("/").filter((s) => s && s !== ".");
  if (segments.length === 0 || segments.includes("..")) {
    throw new Error(`arquivo alterado invalido: ${raw}`);
  }
  return segments.join("/");
}

function matchesDeclaredPath(file, declared) {
  // Diretorio declarado (termina em /) casa por prefixo; arquivo declarado
  // casa so exato (NordesteGastronomia.tsx nao casa .tsx.bak).
  return declared.endsWith("/") ? file.startsWith(declared) : file === declared;
}

export function selectModules(modules, changedFiles) {
  if (changedFiles.some((f) => GATE_FILES.has(f))) return [...modules];
  return modules.filter((mod) =>
    changedFiles.some(
      (f) => mod.paths.some((p) => matchesDeclaredPath(f, p)) || mod.specs.includes(f),
    ),
  );
}

export function parseArgs(args) {
  const parsed = { all: false, dryRun: false, changed: null };
  for (let i = 0; i < args.length; i += 1) {
    const arg = args[i];
    if (arg === "--all") parsed.all = true;
    else if (arg === "--dry-run") parsed.dryRun = true;
    else if (arg === "--changed") {
      parsed.changed = [];
      while (i + 1 < args.length && !args[i + 1].startsWith("--")) {
        parsed.changed.push(args[i + 1]);
        i += 1;
      }
    } else {
      throw new Error(`argumento desconhecido: ${arg} (use --all, --dry-run, --changed <arquivos>)`);
    }
  }
  return parsed;
}

function main() {
  let parsed;
  let modules;
  let changed;
  try {
    parsed = parseArgs(process.argv.slice(2));
    const manifest = JSON.parse(
      readFileSync(new URL("./module-certification.manifest.json", import.meta.url), "utf8"),
    );
    modules = validateManifest(manifest);
    const rawChanged = parsed.all
      ? []
      : (parsed.changed ?? (process.env.CHANGED_FILES ?? "").split("\n")).filter((f) => f.trim());
    changed = rawChanged.map((f) => normalizeChangedPath(f));
  } catch (error) {
    console.error(`[certify] ${error.message}`);
    process.exit(2);
  }

  if (!parsed.all && changed.length === 0) {
    console.error("[certify] nenhum arquivo alterado informado; use --all ou --changed <arquivos>");
    process.exit(2);
  }

  const selected = parsed.all ? modules : selectModules(modules, changed);

  if (selected.length === 0) {
    console.log("[certify] nenhum modulo ativo tocado; nada a certificar");
    process.exit(0);
  }

  let failed = false;
  for (const mod of selected) {
    const missing = mod.specs.filter((s) => !existsSync(s));
    if (missing.length > 0) {
      console.error(`[certify] ${mod.id}: specs ausentes ${missing.join(", ")}`);
      failed = true;
      continue;
    }
    console.log(`[certify] ${mod.id} (${mod.route}) offline=${mod.offline} live=${mod.live}: ${mod.specs.length} specs`);
    if (parsed.dryRun) continue;
    const run = spawnSync("npx", ["vitest", "--run", ...mod.specs], { stdio: "inherit", shell: process.platform === "win32" });
    if (run.status !== 0) failed = true;
  }
  process.exit(failed ? 1 : 0);
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main();
}
