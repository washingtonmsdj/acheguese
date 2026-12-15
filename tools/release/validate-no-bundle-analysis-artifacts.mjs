import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

// Gate fail-closed de artefatos de analise de bundle no dist publicavel.
//
// Contexto (auditoria 2026-12-14): ANALYZE_BUNDLE=true (ou --mode analyze)
// num build de producao emitia dist/stats.html (rollup-plugin-visualizer:
// grafo completo de modulos com caminhos e tamanhos) e
// dist/.vite/manifest.json. O outputDirectory da Vercel e o dist inteiro e
// o rewrite /(.*) -> /index.html nao bloqueia arquivo existente no dist
// (filesystem vem antes), entao /stats.html era servido publicamente. O
// validate-bundle-budget so lista dist/assets: o stats nem pesava no gate.
//
// Correcao na origem (vite.config.ts): build de analise sai para
// .bundle-analysis/ e a flag reprova build na Vercel. Este gate e a defesa
// em profundidade no runner de producao: reprova o deploy se qualquer
// artefato de analise restar em qualquer ponto do dist (copia de public/,
// regressao do outDir, deploy manual de dist de analise antigo).

const FORBIDDEN_BASENAMES = new Set([
  "stats.html",
  "root-bundle-report.json",
  "root-bundle-report.md",
]);

function walkFiles(dir, baseDir, failures) {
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
    if (entry.isDirectory()) {
      files.push(...walkFiles(entryPath, baseDir, failures));
    } else if (entry.isFile() || entry.isSymbolicLink()) {
      // Symlink conta como arquivo servivel: seguir e conferir o nome.
      files.push(entryPath);
    }
  }
  return files;
}

export function validateNoBundleAnalysisArtifacts(distDir) {
  const failures = [];

  if (!fs.existsSync(distDir) || !fs.statSync(distDir).isDirectory()) {
    return { failures: [`dist nao encontrado: ${distDir}`] };
  }

  for (const filePath of walkFiles(distDir, distDir, failures)) {
    const relativePath = path
      .relative(distDir, filePath)
      .replaceAll("\\", "/");
    const segments = relativePath.split("/");
    const basename = segments[segments.length - 1];

    if (FORBIDDEN_BASENAMES.has(basename)) {
      failures.push(`artefato de analise publicavel no dist: ${relativePath}`);
      continue;
    }
    if (segments.includes(".bundle-analysis")) {
      failures.push(`artefato de analise publicavel no dist: ${relativePath}`);
      continue;
    }
    // Manifest do Vite so existe para analise neste repo (build.manifest
    // amarrado a shouldAnalyzeBundle); no dist publicavel ele mapeia
    // fontes -> chunks sem necessidade publica.
    if (
      segments.length >= 2 &&
      segments[segments.length - 2] === ".vite" &&
      basename === "manifest.json"
    ) {
      failures.push(`manifest de analise publicavel no dist: ${relativePath}`);
    }
  }

  return { failures };
}

const isMain =
  process.argv[1] &&
  path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);

if (isMain) {
  const distDir = process.argv[2] ?? "dist";
  const { failures } = validateNoBundleAnalysisArtifacts(distDir);

  if (failures.length > 0) {
    console.error("[no-bundle-analysis-artifacts] FALHOU:");
    for (const failure of failures) console.error(`  - ${failure}`);
    console.error(
      "[no-bundle-analysis-artifacts] analise de bundle e artefato interno " +
        "(.bundle-analysis/); nenhum stats/manifest/relatorio pode ir para o dist publicavel",
    );
    process.exit(1);
  }

  console.log("[no-bundle-analysis-artifacts] ok");
}
