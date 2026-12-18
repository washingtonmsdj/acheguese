import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

// Gate fail-closed de exposicao de sourcemaps no dist publicavel.
//
// Contexto (auditoria 2026-12-14, @sentry/vite-plugin 5.4.1):
// - O build so gera mapas quando SENTRY_AUTH_TOKEN existe em producao e
//   VITE_SKIP_SOURCEMAP nao esta ligado; o plugin do Sentry sobe os mapas
//   e apaga `dist/assets/**/*.map` em `finally` (mesmo se o upload falhar).
// - Mas a delecao por arquivo engole erro (so log debug) e o erro de
//   upload, sem `errorHandler`, tambem nao derruba o build: um mapa que
//   sobrevive a delecao seria servido publicamente, com Cache-Control
//   immutable de 1 ano em /assets/* (vercel.json), contendo sourcesContent
//   completo do codigo-fonte.
// - Mapa fora de dist/assets (ex.: copiado de public/) escapava tanto da
//   delecao quanto do validate-bundle-budget (que so lista dist/assets).
// - `sourcemap: true` ainda deixava `//# sourceMappingURL=` nos chunks,
//   apontando para o mapa apagado; vite.config.ts usa "hidden".
//
// Onda 304B: nome/extensao nao provam ausencia. Um mapa renomeado para
// nome da allowlist do dist (`assets/x-abc.js`, `manifest.json`) passava
// neste gate (so `.map` e `sourceMappingURL` em .js/.css eram olhados) e
// no validate-dist-public-artifacts (nome permitido), servindo o
// sourcesContent inteiro. Idem `sourceMappingURL` inline no index.html e
// mapa alcancavel so por diretorio symlinkado (nunca descido). A
// deteccao passa a ser por conteudo, em todo arquivo do dist: assinatura
// JSON de sourcemap v3 (chaves citadas, inclusive escapadas dentro de
// string) e referencia `sourceMappingURL=` em qualquer arquivo. Dist
// vazio reprova: erro nao e vazio limpo.
//
// Este gate roda depois do build no runner de producao
// (run-vercel-production-build.mjs) e reprova o deploy se qualquer mapa
// ou referencia a mapa restar em qualquer ponto do dist.

const SOURCE_MAPPING_URL = /sourceMappingURL\s*=/;
// Assinatura de sourcemap v3 serializado (JSON, possivelmente escapado
// dentro de uma string JS/HTML): chaves citadas sao o que distingue o
// mapa de um objeto JS comum `{ version: 3, sources: [...] }`.
const MAP_VERSION = /\\?"version\\?"\s*:\s*3\b/;
const MAP_SOURCES = /\\?"sources\\?"\s*:/;
const MAP_BODY = /\\?"(?:sourcesContent|mappings)\\?"\s*:/;

function isSourcemapContent(text) {
  return MAP_VERSION.test(text) && MAP_SOURCES.test(text) && MAP_BODY.test(text);
}

function walkFiles(dir, baseDir, failures, visitedDirs) {
  let realDir;
  try {
    realDir = fs.realpathSync(dir);
  } catch {
    failures.push(
      `diretorio nao legivel no dist: ${path.relative(baseDir, dir).replaceAll("\\", "/") || "."}`,
    );
    return [];
  }
  if (visitedDirs.has(realDir)) {
    failures.push(
      `ciclo de symlink no dist: ${path.relative(baseDir, dir).replaceAll("\\", "/") || "."}`,
    );
    return [];
  }
  visitedDirs.add(realDir);

  let entries;
  try {
    entries = fs.readdirSync(dir, { withFileTypes: true });
  } catch {
    failures.push(
      `diretorio nao legivel no dist: ${path.relative(baseDir, dir).replaceAll("\\", "/") || "."}`,
    );
    return [];
  }

  const files = [];
  for (const entry of entries) {
    const entryPath = path.join(dir, entry.name);
    const relativePath = path
      .relative(baseDir, entryPath)
      .replaceAll("\\", "/");
    let stat;
    try {
      // stat (nao lstat): symlink conta pelo alvo, que e o que seria
      // servido; symlink quebrado nao prova ausencia e reprova.
      stat = fs.statSync(entryPath);
    } catch {
      failures.push(`arquivo nao legivel no dist: ${relativePath}`);
      continue;
    }
    if (stat.isDirectory()) {
      files.push(...walkFiles(entryPath, baseDir, failures, visitedDirs));
    } else if (stat.isFile()) {
      files.push(entryPath);
    } else {
      failures.push(`entrada nao regular no dist: ${relativePath}`);
    }
  }
  return files;
}

export function validateNoExposedSourcemaps(distDir) {
  const failures = [];

  let distStat;
  try {
    distStat = fs.statSync(distDir);
  } catch {
    return { failures: [`dist nao encontrado: ${distDir}`] };
  }
  if (!distStat.isDirectory()) {
    return { failures: [`dist nao encontrado: ${distDir}`] };
  }

  const files = walkFiles(distDir, distDir, failures, new Set());
  if (files.length === 0 && failures.length === 0) {
    failures.push(`dist vazio, build incompleto: ${distDir}`);
  }

  for (const filePath of files) {
    const relativePath = path
      .relative(distDir, filePath)
      .replaceAll("\\", "/");
    const extension = path.extname(filePath).toLowerCase();

    if (extension === ".map") {
      failures.push(`sourcemap publicavel no dist: ${relativePath}`);
      continue;
    }

    let content;
    try {
      // latin1 preserva os bytes ASCII das assinaturas em qualquer
      // arquivo (html/json/txt/svg/binario), sem falhar em UTF-8 invalido.
      content = fs.readFileSync(filePath, "latin1");
    } catch {
      failures.push(`arquivo nao legivel no dist: ${relativePath}`);
      continue;
    }
    if (isSourcemapContent(content)) {
      failures.push(
        `conteudo de sourcemap publicavel no dist: ${relativePath}`,
      );
    }
    if (SOURCE_MAPPING_URL.test(content)) {
      failures.push(
        `referencia sourceMappingURL em arquivo publicavel: ${relativePath}`,
      );
    }
  }

  return { failures };
}

const isMain =
  process.argv[1] &&
  path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);

if (isMain) {
  const distDir = process.argv[2] ?? "dist";
  const { failures } = validateNoExposedSourcemaps(distDir);

  if (failures.length > 0) {
    console.error("[no-exposed-sourcemaps] FALHOU:");
    for (const failure of failures) console.error(`  - ${failure}`);
    console.error(
      "[no-exposed-sourcemaps] sourcemap so existe para upload ao Sentry; " +
        "nenhum mapa ou referencia pode ir para o dist publicavel",
    );
    process.exit(1);
  }

  console.log("[no-exposed-sourcemaps] ok");
}
