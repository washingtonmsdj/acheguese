import { defineConfig } from "vite";
import react from "@vitejs/plugin-react-swc";
import path from "path";
import { fileURLToPath } from "node:url";
import { componentTagger } from "lovable-tagger";
import { visualizer } from "rollup-plugin-visualizer";
import { sentryVitePlugin } from "@sentry/vite-plugin";

const configDir = path.dirname(fileURLToPath(import.meta.url));

function getVendorChunk(id: string): string | undefined {
  if (!id.includes("node_modules")) {
    return undefined;
  }

  if (id.includes("maplibre-gl")) {
    return "vendor-maplibre";
  }

  if (
    id.includes("class-variance-authority") ||
    id.includes("clsx") ||
    id.includes("tailwind-merge")
  ) {
    return "vendor-ui-utils";
  }

  if (
    id.includes("recharts") ||
    id.includes("victory-vendor") ||
    id.includes(`${path.sep}d3-`) ||
    id.includes("/d3-")
  ) {
    return "vendor-charts";
  }

  if (id.includes("qrcode") || id.includes("qrcode.react")) {
    return "vendor-qr";
  }

  // Session Replay (rrweb) fica em chunk proprio, carregado so apos
  // consentimento de analytics + amostragem (sentryReplay.ts). Sem esta
  // excecao, o manual chunk generico abaixo arrastaria o replay de volta
  // para vendor-sentry, baixado por todos os visitantes.
  if (
    id.includes("@sentry-internal/replay") ||
    id.includes("@sentry-internal/replay-canvas")
  ) {
    return "vendor-sentry-replay";
  }

  if (id.includes("@sentry")) {
    return "vendor-sentry";
  }

  if (id.includes("@supabase")) {
    return "vendor-supabase";
  }

  // React/ReactDOM fora do vendor-router: sem isso o Rollup colocava o
  // React dentro do chunk do router, e qualquer mudanca de rota/router
  // invalidava o cache do React inteiro entre deploys. Chunk proprio e
  // estavel; a carga inicial total nao muda, so a cacheabilidade.
  // react-dom/server nunca entra no vendor inicial: se algum import voltar,
  // ele fica no chunk lazy de quem importou, nao na carga da home.
  if (id.includes("react-dom-server") || id.includes("react-dom/server")) {
    return undefined;
  }

  if (
    id.includes(`${path.sep}node_modules${path.sep}react${path.sep}`) ||
    id.includes("/node_modules/react/") ||
    id.includes(`${path.sep}node_modules${path.sep}react-dom${path.sep}`) ||
    id.includes("/node_modules/react-dom/") ||
    id.includes(`${path.sep}node_modules${path.sep}scheduler${path.sep}`) ||
    id.includes("/node_modules/scheduler/")
  ) {
    return "vendor-react";
  }

  if (
    id.includes("react-router-dom") ||
    id.includes(`${path.sep}react-router${path.sep}`) ||
    id.includes("/react-router/")
  ) {
    return "vendor-router";
  }

  if (
    id.includes("@tanstack/react-query") ||
    id.includes("@tanstack/query-core")
  ) {
    return "vendor-query";
  }

  if (id.includes("zustand")) {
    return "vendor-state";
  }

  // Radix fica fora dos manual chunks de proposito: juntar todos os
  // primitivos num vendor unico fazia o toast global puxar ~306 KB de
  // componentes de rotas lazy para a entrada. O Rollup separa por rota.
  // O MotionConfig global mora nos shells lazy; sem carve-out, o
  // shell publico importaria o vendor-motion inteiro (~123 KiB raw)
  // antes da home, que nem usa motion. Os modulos do config/contexto
  // e da preferencia de movimento reduzido sao pequenos e ficam num
  // chunk proprio com teto no bundle budget: se um upgrade da
  // biblioteca reorganizar os caminhos internos, o chunk cresce e o
  // gate reprova em vez de a regressao passar em silencio.
  if (
    (id.includes("framer-motion") &&
      /MotionConfig|reduced-motion|use-constant|filter-props|valid-prop/.test(
        id,
      )) ||
    (id.includes("motion-dom") &&
      /resolve-transition|is-motion-value|reduced-motion/.test(id)) ||
    (id.includes("motion-utils") &&
      /warn-once|format-error-message/.test(id))
  ) {
    return "vendor-motion-config";
  }

  if (id.includes("framer-motion")) {
    return "vendor-motion";
  }

  if (id.includes("date-fns")) {
    return "vendor-date";
  }

  if (id.includes("zod")) {
    return "vendor-validation";
  }

  if (id.includes("lodash-es")) {
    return "vendor-lodash";
  }

  return undefined;
}

function getManualChunk(id: string): string | undefined {
  // Internal application modules must stay under Rollup's graph ownership.
  // Auth and Session have a deliberate one-way source dependency (Auth -> Session),
  // plus shared profile/business consumers. Pinning them to separate manual chunks
  // can manufacture cross-chunk TDZ cycles that do not exist in the source graph.
  // Vendors remain explicitly chunked because they are external, stable boundaries.
  //
  // Única exceção: o módulo que só importa o CSS do MapLibre fica vazio depois
  // do build, e o Rollup funde chunk vazio com outro qualquer. Ele caía no chunk
  // do cliente do banco, e toda página baixava o motor do mapa (~960 KB).
  if (id.replace(/\\/g, "/").endsWith("/src/core/maps/runtime/maplibreRuntimeCss.ts")) {
    return "vendor-maplibre";
  }
  return getVendorChunk(id);
}

export default defineConfig(({ command, mode }) => {
  const shouldUploadSourcemaps =
    mode === "production" && Boolean(process.env.SENTRY_AUTH_TOKEN);
  const skipSourcemap = process.env.VITE_SKIP_SOURCEMAP === "true";
  // Mapa so existe para upload ao Sentry. Com VITE_SKIP_SOURCEMAP ligado o
  // plugin nem entra: antes ele rodava sem mapa nenhum para subir, e o
  // erro resultante era engolido em silencio (ver errorHandler abaixo).
  const shouldGenerateSourcemaps = shouldUploadSourcemaps && !skipSourcemap;
  const skipCompressedSize = process.env.VITE_SKIP_COMPRESSED_SIZE === "true";
  const shouldAnalyzeBundle =
    command === "build" &&
    (mode === "analyze" || process.env.ANALYZE_BUNDLE === "true");
  // Analise de bundle e artefato interno (grafo de modulos, manifest,
  // tamanhos): nunca pode pousar no dist publicavel. Antes, ANALYZE_BUNDLE
  // ligado num build de producao emitia dist/stats.html +
  // dist/.vite/manifest.json servidos publicamente (rewrite da Vercel nao
  // bloqueia arquivo existente no dist; o budget validator so lista
  // dist/assets, entao nem pesava no gate). Agora o build de analise sai
  // inteiro para .bundle-analysis/ (fora do dist, gitignored) e, na
  // Vercel, a flag reprova o build em vez de gerar artefato de analise
  // num deploy: ANALYZE_BUNDLE no ambiente do provider e erro de config,
  // nao intencao de publicar o grafo.
  if (shouldAnalyzeBundle && process.env.VERCEL === "1") {
    throw new Error(
      "ANALYZE_BUNDLE/mode analyze nao pode rodar em build da Vercel: " +
        "remova a flag do ambiente do provider (analise e artefato interno, " +
        "gerado localmente ou no CI em .bundle-analysis/)",
    );
  }

  return {
    server: {
      host: process.env.VITE_DEV_HOST || "127.0.0.1",
      port: 5175,
      strictPort: true,
      proxy: {
        "/api": {
          target: process.env.VITE_API_PROXY_TARGET || "http://localhost:3000",
          changeOrigin: true,
        },
      },
      hmr: {
        overlay: false,
      },
      allowedHosts: [
        ".ngrok-free.dev",
        ".ngrok.io",
        ".ngrok-free.app",
        ".loca.lt",
        ".localhost.run",
      ],
    },

    plugins: [
      react(),
      mode === "development" ? componentTagger() : null,
      shouldAnalyzeBundle
        ? visualizer({
            filename: "./.bundle-analysis/stats.html",
            open: false,
            gzipSize: false,
            brotliSize: false,
          })
        : null,
      shouldGenerateSourcemaps
        ? sentryVitePlugin({
            org: process.env.SENTRY_ORG || "ordax",
            project: process.env.SENTRY_PROJECT || "ordax-saas",
            authToken: process.env.SENTRY_AUTH_TOKEN,
            telemetry: false,
            // Sem errorHandler, o plugin (5.4.1) loga o erro de
            // release/upload e o build segue verde: deploy sem mapa no
            // Sentry e sem ninguem perceber. Relancar derruba o build;
            // a delecao dos mapas roda em finally de qualquer forma, e
            // o gate validate-no-exposed-sourcemaps confere o dist.
            errorHandler: (err) => {
              throw err;
            },
            sourcemaps: {
              assets: "./dist/assets/**",
              ignore: ["node_modules"],
              // Dist inteiro, nao so assets: mapa copiado de public/
              // para a raiz do dist escapava da delecao e era servido.
              filesToDeleteAfterUpload: ["./dist/**/*.map"],
            },
          })
        : null,
    ].filter((plugin): plugin is NonNullable<typeof plugin> => plugin !== null),

    resolve: {
      alias: {
        "@": path.resolve(configDir, "./src"),
        "@/app": path.resolve(configDir, "./src/app"),
        "@/shared": path.resolve(configDir, "./src/shared"),
        "@/core": path.resolve(configDir, "./src/core"),
        "@/integrations": path.resolve(configDir, "./src/integrations"),
        "@/modules": path.resolve(configDir, "./src/modules"),
        "@/components": path.resolve(configDir, "./src/components"),
        "@/services": path.resolve(configDir, "./src/services"),
        "@/hooks": path.resolve(configDir, "./src/hooks"),
        lodash: "lodash-es",
      },
      extensions: [".mjs", ".js", ".mts", ".ts", ".jsx", ".tsx", ".json"],
      mainFields: ["browser", "module", "main"],
      dedupe: ["react", "react-dom", "react/jsx-runtime"],
    },

    build: {
      // Build de analise isolado do dist publicavel: manifest, chunks e
      // copia de public/ vao para .bundle-analysis/dist. O reporter
      // (tools/performance/report-root-bundle.mjs) le dai. Build normal
      // segue em dist, sem manifest e sem stats.
      outDir: shouldAnalyzeBundle ? ".bundle-analysis/dist" : "dist",
      target: "es2020",
      minify: "esbuild",
      cssCodeSplit: true,
      manifest: shouldAnalyzeBundle,
      // "hidden": gera o .map para o upload ao Sentry sem gravar
      // `//# sourceMappingURL=` no chunk. Com `true`, o comentario
      // sobrevivia a delecao do mapa e apontava qualquer visitante
      // para o arquivo (404 hoje, fonte completa se a delecao falhar).
      // O plugin localiza o mapa pelo arquivo irmao `<chunk>.js.map`.
      sourcemap: shouldGenerateSourcemaps ? "hidden" : false,
      reportCompressedSize: !skipCompressedSize,
      chunkSizeWarningLimit: 1100,
      rollupOptions: {
        output: {
          manualChunks: (id) => getManualChunk(id),
          hoistTransitiveImports: false,
          chunkFileNames: "assets/[name]-[hash].js",
          entryFileNames: "assets/[name]-[hash].js",
          assetFileNames: "assets/[name]-[hash][extname]",
        },
      },
    },

    optimizeDeps: {
      // Pre-bundle the SPA, not standalone documentation and design previews.
      entries: ["index.html"],
      include: [
        "react",
        "react-dom",
        "react-router-dom",
        "@tanstack/react-query",
        "lodash-es",
      ],
    },

    preview: {
      port: 5175,
      strictPort: true,
      host: process.env.VITE_PREVIEW_HOST || "127.0.0.1",
    },
  };
});
