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
//
// Nome nao basta (onda 305B): o stats renomeado para um nome da allowlist
// do dist (manifest.json) e o manifest do Vite renomeado para
// assets/index-abc.js passavam neste gate E no
// validate-dist-public-artifacts, servindo o grafo de modulos. Por isso a
// deteccao e tambem por conteudo, em todo arquivo do dist, e a travessia
// segue symlink de diretorio pelo alvo (antes o conteudo atras do link
// nunca era enumerado), com ciclo, symlink quebrado, entrada nao-regular
// e dist vazio reprovando nomeados em vez de "ok".

const FORBIDDEN_BASENAMES = new Set([
  "stats.html",
  "root-bundle-report.json",
  "root-bundle-report.md",
]);

// Assinaturas de conteudo dos artefatos de analise que este repo gera:
// visualizer (titulo padrao, runner do template e o JSON raw-data /
// embutido com nodeParts+nodeMetas), manifest do Vite (entradas com
// file+src+isEntry) e relatorio root-bundle (JSON e markdown do
// tools/performance/report-root-bundle.mjs). Chaves citadas, inclusive
// escapadas dentro de string JS; nenhuma ocorre em src/ ou public/.
const quotedKey = (key) => new RegExp(`\\\\?"${key}\\\\?"\\s*:`);
const CONTENT_SIGNATURES = [
  {
    label: "stats do visualizer (titulo)",
    test: (content) => /<title>\s*Rollup Visualizer\s*<\/title>/i.test(content),
  },
  {
    label: "stats do visualizer (runner do template)",
    test: (content) =>
      content.includes("drawChart.default(") && /\bconst data\s*=/.test(content),
  },
  {
    label: "grafo do visualizer (nodeParts/nodeMetas)",
    test: (content) =>
      quotedKey("nodeParts").test(content) && quotedKey("nodeMetas").test(content),
  },
  {
    label: "manifest do Vite (file/src/isEntry)",
    test: (content) =>
      quotedKey("isEntry").test(content) &&
      quotedKey("file").test(content) &&
      quotedKey("src").test(content),
  },
  {
    label: "relatorio root-bundle (JSON)",
    test: (content) =>
      quotedKey("sourcesFound").test(content) &&
      quotedKey("invariants").test(content) &&
      quotedKey("groups").test(content),
  },
  {
    label: "relatorio root-bundle (markdown)",
    test: (content) =>
      content.includes("# Root bundle report") &&
      content.includes("Landing separation invariants"),
  },
];

function walkDist(distDir, failures) {
  const files = [];
  const walk = (absoluteDir, relativeDir, ancestors) => {
    let entries;
    try {
      entries = fs.readdirSync(absoluteDir, { withFileTypes: true });
    } catch {
      failures.push(`diretorio nao legivel no dist: ${relativeDir || "."}`);
      return;
    }
    for (const entry of [...entries].sort((a, b) =>
      a.name.localeCompare(b.name),
    )) {
      const absolute = path.join(absoluteDir, entry.name);
      const relative = relativeDir ? `${relativeDir}/${entry.name}` : entry.name;
      let stat;
      try {
        // stat (nao lstat): symlink conta pelo alvo servivel; quebrado
        // reprova nomeado em vez de sumir da enumeracao.
        stat = fs.statSync(absolute);
      } catch {
        failures.push(
          `entrada ilegivel ou symlink quebrado no dist: ${relative}`,
        );
        continue;
      }
      if (stat.isDirectory()) {
        let real;
        try {
          real = fs.realpathSync(absolute);
        } catch {
          failures.push(`diretorio nao legivel no dist: ${relative}`);
          continue;
        }
        if (ancestors.has(real)) {
          failures.push(`ciclo de symlink no dist: ${relative}`);
          continue;
        }
        walk(absolute, relative, new Set([...ancestors, real]));
      } else if (stat.isFile()) {
        files.push({ absolute, relative });
      } else {
        failures.push(`entrada nao-regular no dist: ${relative}`);
      }
    }
  };

  let rootReal;
  try {
    rootReal = fs.realpathSync(distDir);
  } catch {
    rootReal = distDir;
  }
  walk(distDir, "", new Set([rootReal]));
  return files;
}

export function validateNoBundleAnalysisArtifacts(distDir) {
  const failures = [];

  let rootStat;
  try {
    rootStat = fs.statSync(distDir);
  } catch {
    return { failures: [`dist nao encontrado: ${distDir}`] };
  }
  if (!rootStat.isDirectory()) {
    return { failures: [`dist nao encontrado: ${distDir}`] };
  }

  const files = walkDist(distDir, failures);
  if (files.length === 0 && failures.length === 0) {
    failures.push("dist vazio: nenhum artefato para publicar");
  }

  for (const { absolute, relative } of files) {
    const segments = relative.split("/");
    const basename = segments[segments.length - 1].toLowerCase();
    const lowerSegments = segments.map((segment) => segment.toLowerCase());

    if (FORBIDDEN_BASENAMES.has(basename)) {
      failures.push(`artefato de analise publicavel no dist: ${relative}`);
      continue;
    }
    if (lowerSegments.includes(".bundle-analysis")) {
      failures.push(`artefato de analise publicavel no dist: ${relative}`);
      continue;
    }
    // Manifest do Vite so existe para analise neste repo (build.manifest
    // amarrado a shouldAnalyzeBundle); no dist publicavel ele mapeia
    // fontes -> chunks sem necessidade publica.
    if (
      lowerSegments.length >= 2 &&
      lowerSegments[lowerSegments.length - 2] === ".vite" &&
      basename === "manifest.json"
    ) {
      failures.push(`manifest de analise publicavel no dist: ${relative}`);
      continue;
    }

    let content;
    try {
      // latin1: binario (imagem/fonte/wasm) nao quebra a leitura e as
      // assinaturas sao ASCII.
      content = fs.readFileSync(absolute, "latin1");
    } catch {
      failures.push(`arquivo nao legivel no dist: ${relative}`);
      continue;
    }
    for (const signature of CONTENT_SIGNATURES) {
      if (signature.test(content)) {
        failures.push(
          `artefato de analise publicavel no dist: ${relative} (${signature.label})`,
        );
        break;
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
