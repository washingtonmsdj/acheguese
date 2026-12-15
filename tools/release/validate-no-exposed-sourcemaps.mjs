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
// Este gate roda depois do build no runner de producao
// (run-vercel-production-build.mjs) e reprova o deploy se qualquer mapa
// ou referencia a mapa restar em qualquer ponto do dist.

const SOURCE_MAPPING_URL = /sourceMappingURL\s*=/;
const SCANNED_EXTENSIONS = new Set([".js", ".mjs", ".cjs", ".css"]);

function walkFiles(dir, baseDir, failures) {
  let entries;
  try {
    entries = fs.readdirSync(dir, { withFileTypes: true });
  } catch {
    failures.push(`diretorio nao legivel no dist: ${path.relative(baseDir, dir).replaceAll("\\", "/") || "."}`);
    return [];
  }

  const files = [];
  for (const entry of entries) {
    const entryPath = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      files.push(...walkFiles(entryPath, baseDir, failures));
    } else if (entry.isFile() || entry.isSymbolicLink()) {
      // Symlink conta como arquivo servivel: seguir e conferir o alvo.
      files.push(entryPath);
    }
  }
  return files;
}

export function validateNoExposedSourcemaps(distDir) {
  const failures = [];

  if (!fs.existsSync(distDir) || !fs.statSync(distDir).isDirectory()) {
    return { failures: [`dist nao encontrado: ${distDir}`] };
  }

  for (const filePath of walkFiles(distDir, distDir, failures)) {
    const relativePath = path
      .relative(distDir, filePath)
      .replaceAll("\\", "/");
    const extension = path.extname(filePath).toLowerCase();

    if (extension === ".map") {
      failures.push(`sourcemap publicavel no dist: ${relativePath}`);
      continue;
    }

    if (SCANNED_EXTENSIONS.has(extension)) {
      let content;
      try {
        content = fs.readFileSync(filePath, "utf8");
      } catch {
        failures.push(`arquivo nao legivel no dist: ${relativePath}`);
        continue;
      }
      if (SOURCE_MAPPING_URL.test(content)) {
        failures.push(
          `referencia sourceMappingURL em arquivo publicavel: ${relativePath}`,
        );
      }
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
