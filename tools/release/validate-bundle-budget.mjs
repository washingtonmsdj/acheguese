import fs from "node:fs";
import path from "node:path";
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
// Tetos com folga de ~15-25% sobre o medido: regressao real reprova,
// crescimento organico pequeno nao. Subir teto exige justificativa no PR
// que o altera (ratchet, nao teto decorativo). chunkSizeWarningLimit do
// Vite (1100 KiB) continua warning; aqui o mesmo limite vira erro por chunk.

const KiB = 1024;

export const BUNDLE_BUDGETS = {
  // Carga inicial da home: entry + modulepreload + stylesheet do index.html.
  initialRawKiB: 700,
  initialGzipKiB: 160,
  // Vendors nomeados (manualChunks em vite.config.ts). Ausencia reprova:
  // renomear/remover vendor exige atualizar este budget conscientemente.
  vendors: {
    "vendor-maplibre": { rawKiB: 1100, gzipKiB: 300 },
    "vendor-sentry": { rawKiB: 550, gzipKiB: 180 },
    "vendor-charts": { rawKiB: 475, gzipKiB: 125 },
    "vendor-router": { rawKiB: 225, gzipKiB: 75 },
    "vendor-supabase": { rawKiB: 220, gzipKiB: 60 },
    "vendor-motion": { rawKiB: 160, gzipKiB: 55 },
  },
  // Qualquer chunk JS individual (lazy de rota incluso).
  maxChunkRawKiB: 1100,
  maxChunkGzipKiB: 320,
  totalJsRawKiB: 7600,
  totalJsGzipKiB: 2350,
  totalCssRawKiB: 950,
  totalAssetsRawKiB: 10240,
};

function gzipKiB(buffer) {
  return zlib.gzipSync(buffer, { level: 9 }).length / KiB;
}

function listAssets(assetsDir) {
  return fs
    .readdirSync(assetsDir, { withFileTypes: true })
    .filter((entry) => entry.isFile())
    .map((entry) => {
      const filePath = path.join(assetsDir, entry.name);
      const buffer = fs.readFileSync(filePath);
      return {
        name: entry.name,
        rawKiB: buffer.length / KiB,
        gzipKiB: gzipKiB(buffer),
      };
    });
}

function initialAssets(distDir, assets) {
  const html = fs.readFileSync(path.join(distDir, "index.html"), "utf8");
  const refs = new Set();
  for (const match of html.matchAll(
    /(?:src|href)="\/assets\/([^"]+\.(?:js|css))"/g,
  )) {
    refs.add(match[1]);
  }
  return assets.filter((asset) => refs.has(asset.name));
}

export function validateBundleBudget(distDir = "dist") {
  const assetsDir = path.join(distDir, "assets");
  if (!fs.existsSync(assetsDir)) {
    return [`dist assets nao encontrados em ${assetsDir} (build nao rodou?)`];
  }

  const assets = listAssets(assetsDir);
  const js = assets.filter((asset) => asset.name.endsWith(".js"));
  const css = assets.filter((asset) => asset.name.endsWith(".css"));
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

  const initial = initialAssets(distDir, assets);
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

  for (const [vendor, budget] of Object.entries(BUNDLE_BUDGETS.vendors)) {
    const chunks = js.filter((asset) => asset.name.startsWith(`${vendor}-`));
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

if (import.meta.url === `file://${process.argv[1]}`) {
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
