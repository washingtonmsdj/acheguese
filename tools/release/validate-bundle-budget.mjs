import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import zlib from "node:zlib";

// Bundle budget gate (Canonical Release Build Preflight + Vercel build).
//
// Medido em 2026-12-14 sobre a main 85ef28b (build de producao, VM):
//   entry index-*.js          5.8 KiB raw /   2.6 KiB gz
//   initial (entry+preload+css) 574 KiB raw / 125 KiB gz
//   vendor-maplibre           959 KiB raw / 249 KiB gz
//   vendor-sentry             438 KiB raw / 145 KiB gz
//   vendor-charts             374 KiB raw /  96 KiB gz
//   vendor-router             177 KiB raw /  58 KiB gz
//   vendor-supabase           170 KiB raw /  45 KiB gz
//   vendor-motion             123 KiB raw /  40 KiB gz
//   total JS                6,578 KiB raw / 2,013 KiB gz
//   total CSS                 775 KiB raw
//   total assets              8.17 MiB raw
//
// Remedido em 2026-12-14 sobre a main 2a8c041 + lote bundle (VM):
//   vendor-react proprio (antes dentro do vendor-router) 139 KiB / 45 gz
//   vendor-router sem React                               39 KiB / 14 gz
//   react-dom/server fora do cliente: MapLibreAdapterRuntime
//     127 -> 57 KiB, total JS 6,580 -> 6,510 KiB raw
//   initial (preload) 574 -> 492 KiB raw / 125 -> 98 KiB gz
//     (router/query saem do preload e entram no import dinamico do app)
//
// Onda 296B (desenho onda 265): o universo e o dist inteiro, nao so
// dist/assets. public/ e copiado verbatim para a raiz do dist e servido
// pela Vercel sem passar pelo bundler: um hero de 5 MiB em
// public/territory/ ou um sw.js gigante passavam em todos os gates
// (os vizinhos cobrem exposicao, nao peso). Nao-assets (copia de
// public/ + index.html gerado) tem tetos proprios, medidos em
// 2026-12-17 sobre public/: 2387,5 KiB em 46 arquivos, maior arquivo
// territory/heroes/salvador.jpg 248,6 KiB, JS de raiz 17,7 KiB raw /
// 5,9 gzip (sw+offline+theme-init+service-worker). Folga ~21% no
// total/single, teto absoluto baixo no JS fora do bundler. Exclusao
// declarada: dist/release.json nasce depois deste gate no runner
// (identidade pequena; exposicao coberta pela allowlist final).
// .map/stats fora de assets pesam aqui e reprovam nos gates dedicados
// de exposicao (SSOT, sem duplicar a regra).
//
// Tetos com folga de ~15-25% sobre o medido: regressao real reprova,
// crescimento organico pequeno nao. Subir teto exige justificativa no PR
// que o altera (ratchet, nao teto decorativo). chunkSizeWarningLimit do
// Vite (1100 KiB) continua warning; aqui o mesmo limite vira erro por chunk.

const KiB = 1024;

// So o runtime do mapa pode arrastar o MapLibre por import estatico. Medido em
// 2026-12-27: o Rollup fundiu um chunk vazio com o do cliente do banco e toda
// pagina passou a baixar ~960 KiB de mapa sem nenhum teto acima reprovar.
const MAP_ENGINE_CHUNK = "vendor-maplibre";
const MAP_ENGINE_OWNERS = ["MapLibreAdapterRuntime", "maplibreWorkerRuntime"];
const STATIC_IMPORT_PATTERN = /(?:from|import)\s*["']\.\/([^"']+)["']/g;

export const BUNDLE_BUDGETS = {
  // Carga inicial da home: entry + modulepreload + stylesheet do index.html.
  initialRawKiB: 600,
  initialGzipKiB: 125,
  // Vendors nomeados (manualChunks em vite.config.ts). Ausencia reprova:
  // renomear/remover vendor exige atualizar este budget conscientemente.
  vendors: {
    "vendor-maplibre": { rawKiB: 1100, gzipKiB: 300 },
    // Replay lazy (2026-12-14): vendor-sentry 133/46 + replay 124/40,
    // este ultimo so apos consentimento de analytics + amostragem.
    "vendor-sentry": { rawKiB: 170, gzipKiB: 60 },
    "vendor-sentry-replay": { rawKiB: 160, gzipKiB: 52 },
    "vendor-charts": { rawKiB: 475, gzipKiB: 125 },
    "vendor-react": { rawKiB: 170, gzipKiB: 55 },
    "vendor-router": { rawKiB: 50, gzipKiB: 20 },
    "vendor-supabase": { rawKiB: 220, gzipKiB: 60 },
    "vendor-motion": { rawKiB: 160, gzipKiB: 55 },
    // So o MotionConfig global (shells lazy): teto pequeno de
    // proposito. Se crescer, o shell publico voltou a pagar a
    // biblioteca de animacao antes da home.
    "vendor-motion-config": { rawKiB: 16, gzipKiB: 6 },
    "vendor-query": { rawKiB: 55, gzipKiB: 18 },
    "vendor-validation": { rawKiB: 105, gzipKiB: 30 },
    "vendor-date": { rawKiB: 35, gzipKiB: 11 },
    "vendor-lodash": { rawKiB: 30, gzipKiB: 12 },
    "vendor-ui-utils": { rawKiB: 27, gzipKiB: 10 },
  },
  // Qualquer chunk JS individual (lazy de rota incluso).
  maxChunkRawKiB: 1100,
  maxChunkGzipKiB: 320,
  // Qualquer asset individual nao-JS (imagem/fonte/wasm): sem teto proprio,
  // um arquivo gigante passava enquanto o total de assets coubesse.
  maxSingleAssetRawKiB: 1100,
  totalJsRawKiB: 7600,
  totalJsGzipKiB: 2350,
  totalCssRawKiB: 950,
  totalAssetsRawKiB: 10240,
  // Nao-assets: copia de public/ + index.html (ver cabecalho).
  totalNonAssetsRawKiB: 2900,
  maxSingleNonAssetRawKiB: 300,
  // 2026-12-18 legados: sw.js endurecido (allowlist de cache runtime +
  // URL de notificacao launch-safe) mediu 24,1 raw / 8,7 gzip no CI;
  // teto sobe com folga curta, nao decorativo.
  nonAssetJsRawKiB: 26,
  nonAssetJsGzipKiB: 10,
};

function gzipKiB(buffer) {
  return zlib.gzipSync(buffer, { level: 9 }).length / KiB;
}

// Chunk nao e so .js: worker/formato novo pode sair .mjs (o worker do
// MapLibre nasce .mjs na fonte) e escapava de vendor, teto por chunk,
// total JS e carga inicial. .cjs entra pela mesma razao.
const JS_ASSET_PATTERN = /\.(?:js|mjs|cjs)$/i;
const CSS_ASSET_PATTERN = /\.css$/i;

// Gzip so para texto: gzip de jpg/webp e ruido e custo a toa. Os
// tetos gzip existentes incidem sobre JS/CSS, sempre texto.
const TEXT_ASSET_PATTERN = /\.(?:js|mjs|cjs|css|html|json|xml|txt|svg)$/i;

// Varredura do dist inteiro, nomes relativos POSIX. Fail-closed:
// diretorio/arquivo ilegivel e symlink quebrado viram falha nomeada,
// nunca excecao nem skip silencioso; symlink valido segue o alvo e
// pesa (e servido). Ciclo de symlink de diretorio reprova.
function listDistFiles(distDir, failures) {
  const files = [];
  const visitedDirs = new Set();

  const walk = (dir, prefix) => {
    let realDir;
    try {
      realDir = fs.realpathSync(dir);
    } catch {
      failures.push(`diretorio nao legivel no dist: ${prefix || "."}`);
      return;
    }
    if (visitedDirs.has(realDir)) {
      failures.push(`ciclo de diretorio no dist: ${prefix || "."}`);
      return;
    }
    visitedDirs.add(realDir);

    let entries;
    try {
      entries = fs.readdirSync(dir, { withFileTypes: true });
    } catch {
      failures.push(`diretorio nao legivel no dist: ${prefix || "."}`);
      return;
    }
    for (const entry of entries) {
      const name = prefix ? `${prefix}/${entry.name}` : entry.name;
      const filePath = path.join(dir, entry.name);
      let stat;
      try {
        stat = fs.statSync(filePath);
      } catch {
        failures.push(`arquivo nao legivel no dist: ${name}`);
        continue;
      }
      if (stat.isDirectory()) {
        walk(filePath, name);
        continue;
      }
      if (!stat.isFile()) {
        failures.push(`arquivo nao legivel no dist: ${name}`);
        continue;
      }
      let buffer;
      try {
        buffer = fs.readFileSync(filePath);
      } catch {
        failures.push(`arquivo nao legivel no dist: ${name}`);
        continue;
      }
      files.push({
        name,
        rawKiB: buffer.length / KiB,
        gzipKiB: TEXT_ASSET_PATTERN.test(name) ? gzipKiB(buffer) : 0,
      });
    }
  };

  walk(distDir, "");
  return files;
}

function initialAssets(distDir, distFiles, failures) {
  const indexPath = path.join(distDir, "index.html");
  if (!fs.existsSync(indexPath)) return [];
  let html;
  try {
    html = fs.readFileSync(indexPath, "utf8");
  } catch {
    failures.push("arquivo nao legivel no dist: index.html");
    return [];
  }
  // Referencia local JS/CSS do index (entry, modulepreload, stylesheet
  // e JS de raiz tipo /theme-init.js): aspas simples/duplas ou sem
  // aspas. Externo (https://, //) e data: nao pesam no dist.
  const refs = new Set();
  for (const match of html.matchAll(
    /(?:src|href)\s*=\s*(?:"([^"]+)"|'([^']+)'|([^\s>]+))/gi,
  )) {
    const rawRef = match[1] ?? match[2] ?? match[3];
    const ref = rawRef.split(/[?#]/)[0].replace(/^\/+/, "");
    if (!/\.(?:js|mjs|cjs|css)$/i.test(ref)) continue;
    if (/^(?:[a-z][a-z0-9+.-]*:)?\/\//i.test(rawRef)) continue;
    refs.add(ref);
  }
  const byName = new Map(distFiles.map((file) => [file.name, file]));
  const initial = [];
  for (const ref of refs) {
    const file = byName.get(ref);
    if (!file) {
      // Referenciado e ausente = deploy quebrado com gate verde.
      failures.push(`asset inicial referenciado ausente no dist: ${ref}`);
      continue;
    }
    initial.push(file);
  }
  return initial;
}

export function validateBundleBudget(distDir = "dist") {
  const assetsDir = path.join(distDir, "assets");
  let distStat;
  try {
    distStat = fs.statSync(distDir);
  } catch {
    distStat = null;
  }
  if (!distStat?.isDirectory() || !fs.existsSync(assetsDir)) {
    return {
      failures: [
        `dist assets nao encontrados em ${assetsDir} (build nao rodou?)`,
      ],
      report: [],
    };
  }

  const failures = [];
  const distFiles = listDistFiles(distDir, failures);
  if (distFiles.length === 0 && failures.length === 0) {
    failures.push(`dist vazio em ${distDir} (build nao rodou?)`);
  }
  // Assets mantem o nome relativo a assets/ (labels historicos);
  // nao-assets mantem o caminho relativo ao dist.
  const assets = distFiles
    .filter((file) => file.name.startsWith("assets/"))
    .map((file) => ({ ...file, name: file.name.slice("assets/".length) }));
  const nonAssets = distFiles.filter(
    (file) => !file.name.startsWith("assets/"),
  );
  const js = assets.filter((asset) => JS_ASSET_PATTERN.test(asset.name));
  const css = assets.filter((asset) => CSS_ASSET_PATTERN.test(asset.name));
  const report = [];

  const check = (label, valueKiB, budgetKiB) => {
    report.push(
      `  ${label}: ${valueKiB.toFixed(1)} KiB (teto ${budgetKiB} KiB)`,
    );
    if (valueKiB > budgetKiB) {
      failures.push(
        `${label} ${valueKiB.toFixed(1)} KiB acima do teto ${budgetKiB} KiB`,
      );
    }
  };

  const initial = initialAssets(distDir, distFiles, failures);
  if (initial.length === 0) {
    failures.push("nenhum asset inicial referenciado no dist/index.html");
  }
  check(
    "initial raw",
    initial.reduce((sum, asset) => sum + asset.rawKiB, 0),
    BUNDLE_BUDGETS.initialRawKiB,
  );
  check(
    "initial gzip",
    initial.reduce((sum, asset) => sum + asset.gzipKiB, 0),
    BUNDLE_BUDGETS.initialGzipKiB,
  );

  // Prefixo mais longo vence: chunk de um vendor cujo nome estende outro
  // (vendor-react-dom vs vendor-react) nao pode somar nos dois tetos.
  const vendorNames = Object.keys(BUNDLE_BUDGETS.vendors).sort(
    (a, b) => b.length - a.length,
  );
  const vendorOf = (asset) => {
    const base = asset.name.split("/").pop();
    return vendorNames.find((vendor) => base.startsWith(`${vendor}-`));
  };

  for (const [vendor, budget] of Object.entries(BUNDLE_BUDGETS.vendors)) {
    const chunks = js.filter((asset) => vendorOf(asset) === vendor);
    if (chunks.length === 0) {
      failures.push(
        `${vendor} ausente no build (renomeado/removido? atualize BUNDLE_BUDGETS)`,
      );
      continue;
    }
    check(
      `${vendor} raw`,
      chunks.reduce((sum, asset) => sum + asset.rawKiB, 0),
      budget.rawKiB,
    );
    check(
      `${vendor} gzip`,
      chunks.reduce((sum, asset) => sum + asset.gzipKiB, 0),
      budget.gzipKiB,
    );
  }

  for (const chunk of js) {
    if (chunk.rawKiB > BUNDLE_BUDGETS.maxChunkRawKiB) {
      failures.push(
        `chunk ${chunk.name} ${chunk.rawKiB.toFixed(1)} KiB raw acima do teto ${BUNDLE_BUDGETS.maxChunkRawKiB} KiB`,
      );
    }
    if (chunk.gzipKiB > BUNDLE_BUDGETS.maxChunkGzipKiB) {
      failures.push(
        `chunk ${chunk.name} ${chunk.gzipKiB.toFixed(1)} KiB gzip acima do teto ${BUNDLE_BUDGETS.maxChunkGzipKiB} KiB`,
      );
    }
  }

  for (const chunk of js) {
    const base = chunk.name.split("/").pop();
    if ([MAP_ENGINE_CHUNK, ...MAP_ENGINE_OWNERS].some((owner) => base.startsWith(`${owner}-`))) {
      continue;
    }
    const code = fs.readFileSync(path.join(assetsDir, chunk.name), "utf8");
    for (const [, target] of code.matchAll(STATIC_IMPORT_PATTERN)) {
      if (target.startsWith(`${MAP_ENGINE_CHUNK}-`)) {
        failures.push(`chunk ${chunk.name} arrasta o motor do mapa por import estatico`);
      }
    }
  }

  for (const asset of assets) {
    // Sourcemap em dist e fonte exposta em producao: o plugin do Sentry
    // deleta apos o upload; se sobrou, o build nao pode passar.
    if (/\.map$/i.test(asset.name)) {
      failures.push(`sourcemap em dist/assets: ${asset.name}`);
      continue;
    }
    if (JS_ASSET_PATTERN.test(asset.name)) continue;
    if (asset.rawKiB > BUNDLE_BUDGETS.maxSingleAssetRawKiB) {
      failures.push(
        `asset ${asset.name} ${asset.rawKiB.toFixed(1)} KiB raw acima do teto ${BUNDLE_BUDGETS.maxSingleAssetRawKiB} KiB`,
      );
    }
  }

  check(
    "total JS raw",
    js.reduce((sum, asset) => sum + asset.rawKiB, 0),
    BUNDLE_BUDGETS.totalJsRawKiB,
  );
  check(
    "total JS gzip",
    js.reduce((sum, asset) => sum + asset.gzipKiB, 0),
    BUNDLE_BUDGETS.totalJsGzipKiB,
  );
  check(
    "total CSS raw",
    css.reduce((sum, asset) => sum + asset.rawKiB, 0),
    BUNDLE_BUDGETS.totalCssRawKiB,
  );
  check(
    "total assets raw",
    assets.reduce((sum, asset) => sum + asset.rawKiB, 0),
    BUNDLE_BUDGETS.totalAssetsRawKiB,
  );

  // Nao-assets (public/ + index.html): total, arquivo unico e JS fora
  // do bundler. Mover arquivo entre assets/ e public/ bate num dos
  // dois conjuntos de tetos.
  const nonAssetJs = nonAssets.filter((file) =>
    JS_ASSET_PATTERN.test(file.name),
  );
  check(
    "total nao-assets raw",
    nonAssets.reduce((sum, file) => sum + file.rawKiB, 0),
    BUNDLE_BUDGETS.totalNonAssetsRawKiB,
  );
  check(
    "JS nao-asset raw",
    nonAssetJs.reduce((sum, file) => sum + file.rawKiB, 0),
    BUNDLE_BUDGETS.nonAssetJsRawKiB,
  );
  check(
    "JS nao-asset gzip",
    nonAssetJs.reduce((sum, file) => sum + file.gzipKiB, 0),
    BUNDLE_BUDGETS.nonAssetJsGzipKiB,
  );
  for (const file of nonAssets) {
    if (file.rawKiB > BUNDLE_BUDGETS.maxSingleNonAssetRawKiB) {
      failures.push(
        `arquivo nao-asset ${file.name} ${file.rawKiB.toFixed(1)} KiB raw acima do teto ${BUNDLE_BUDGETS.maxSingleNonAssetRawKiB} KiB`,
      );
    }
  }

  // Breakdown sem teto por pasta: localiza o crescimento. Total do
  // dist e a soma dos dois sub-tetos, so relatorio (regra redundante).
  const byTopFolder = new Map();
  for (const file of nonAssets) {
    const folder = file.name.includes("/")
      ? `${file.name.split("/")[0]}/`
      : "(raiz)";
    byTopFolder.set(folder, (byTopFolder.get(folder) ?? 0) + file.rawKiB);
  }
  const breakdown = [...byTopFolder.entries()]
    .sort((a, b) => b[1] - a[1])
    .map(([folder, kib]) => `${folder} ${kib.toFixed(1)} KiB`)
    .join(", ");
  report.push(`  nao-assets por pasta: ${breakdown || "(nenhum)"}`);
  const topNonAssets = [...nonAssets]
    .sort((a, b) => b.rawKiB - a.rawKiB)
    .slice(0, 5)
    .map((file) => `${file.name} ${file.rawKiB.toFixed(1)} KiB`)
    .join(", ");
  report.push(`  maiores nao-assets: ${topNonAssets || "(nenhum)"}`);
  report.push(
    `  total dist raw: ${distFiles
      .reduce((sum, file) => sum + file.rawKiB, 0)
      .toFixed(1)} KiB (soma dos sub-tetos assets + nao-assets)`,
  );

  return { failures, report };
}

const isMain =
  process.argv[1] &&
  path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);

if (isMain) {
  const distDir = process.argv[2] ?? "dist";
  const result = validateBundleBudget(distDir);
  const failures = Array.isArray(result) ? result : result.failures;
  const report = Array.isArray(result) ? [] : result.report;

  console.log("[bundle-budget] medido vs teto:");
  for (const line of report) console.log(line);

  if (failures.length > 0) {
    console.error("[bundle-budget] FALHOU:");
    for (const failure of failures) console.error(`  - ${failure}`);
    console.error(
      "[bundle-budget] reduza o bundle ou justifique subir o teto em tools/release/validate-bundle-budget.mjs",
    );
    process.exit(1);
  }

  console.log("[bundle-budget] ok");
}
