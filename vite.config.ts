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

  if (id.includes("@sentry")) {
    return "vendor-sentry";
  }

  if (id.includes("@supabase")) {
    return "vendor-supabase";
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
  return getVendorChunk(id);
}

export default defineConfig(({ command, mode }) => {
  const shouldUploadSourcemaps =
    mode === "production" && Boolean(process.env.SENTRY_AUTH_TOKEN);
  const skipSourcemap = process.env.VITE_SKIP_SOURCEMAP === "true";
  const skipCompressedSize = process.env.VITE_SKIP_COMPRESSED_SIZE === "true";
  const shouldAnalyzeBundle =
    command === "build" &&
    (mode === "analyze" || process.env.ANALYZE_BUNDLE === "true");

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
            filename: "./dist/stats.html",
            open: false,
            gzipSize: false,
            brotliSize: false,
          })
        : null,
      shouldUploadSourcemaps
        ? sentryVitePlugin({
            org: process.env.SENTRY_ORG || "ordax",
            project: process.env.SENTRY_PROJECT || "ordax-saas",
            authToken: process.env.SENTRY_AUTH_TOKEN,
            telemetry: false,
            sourcemaps: {
              assets: "./dist/assets/**",
              ignore: ["node_modules"],
              filesToDeleteAfterUpload: ["./dist/assets/**/*.map"],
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
      target: "es2020",
      minify: "esbuild",
      cssCodeSplit: true,
      manifest: shouldAnalyzeBundle,
      sourcemap: shouldUploadSourcemaps && !skipSourcemap,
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
