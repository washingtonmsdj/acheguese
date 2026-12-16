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
// Tetos com folga de ~15-25% sobre o medido: regressao real reprova,
// crescimento organico pequeno nao. Subir teto exige justificativa no PR
// que o altera (ratchet, nao teto decorativo). chunkSizeWarningLimit do
// Vite (1100 KiB) continua warning; aqui o mesmo limite vira erro por chunk.

const KiB = 1024;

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
};

function gzipKiB(buffer) {
  return zlib.gzipSync(buffer, { level: 9 }).length / KiB;
}

// Chunk nao e so .js: worker/formato novo pode sair .mjs (o worker do
// MapLibre nasce .mjs na fonte) e escapava de vendor, teto por chunk,
// total JS e carga inicial. .cjs entra pela mesma razao.
const JS_ASSET_PATTERN = /\.(?:js|mjs|cjs)$/i;
const CSS_ASSET_PATTERN = /\.css$/i;

function listAssets(assetsDir, prefix = "") {
  const assets = [];
  for (const entry of fs.readdirSync(assetsDir, { withFileTypes: true })) {
    const name = prefix ? `${prefix}/${entry.name}` : entry.name;
    const filePath = path.join(assetsDir, entry.name);
    // statSync segue symlink: asset linkado tambem e servido e pesa.
    if (fs.statSync(filePath).isDirectory()) {
      assets.push(...listAssets(filePath, name));
      continue;
    }
    const buffer = fs.readFileSync(filePath);
    assets.push({
      name,
      rawKiB: buffer.length / KiB,
      gzipKiB: gzipKiB(buffer),
    });
  }
  return assets;
}

function initialAssets(distDir, assets) {
  const indexPath = path.join(distDir, "index.html");
  if (!fs.existsSync(indexPath)) return null;
  const html = fs.readFileSync(indexPath, "utf8");
  const refs = new Set();
  for (const match of html.matchAll(
    /(?:src|href)=["']\/?assets\/([^"']+?\.(?:js|mjs|cjs|css))(?:[?#][^"']*)?["']/gi,
  )) {
    refs.add(match[1]);
  }
  return assets.filter((asset) => refs.has(asset.name));
}

export function validateBundleBudget(distDir = "dist") {
  const assetsDir = path.join(distDir, "assets");
  if (!fs.existsSync(assetsDir)) {
    return {
      failures: [
        `dist assets nao encontrados em ${assetsDir} (build nao rodou?)`,
      ],
      report: [],
    };
  }

  const assets = listAssets(assetsDir);
  const js = assets.filter((asset) => JS_ASSET_PATTERN.test(asset.name));
  const css = assets.filter((asset) => CSS_ASSET_PATTERN.test(asset.name));
  const failures = [];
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

  const initial = initialAssets(distDir, assets) ?? [];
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
