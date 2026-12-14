import { defineConfig } from "vitest/config";
import { resolve } from "path";
import { loadEnv } from "vite";

function loadClientEnv(mode: string) {
  return loadEnv(mode, process.cwd(), "VITE_");
}

export default defineConfig(({ mode }) => ({
  test: {
    globals: true,
    environment: "jsdom",
    setupFiles: ["./tests/setup.ts"],
    // Suite operacional compartilha fixtures remotas e não é segura em paralelo por arquivo.
    fileParallelism: false,
    testTimeout: 120000, // 2 minutos para testes operacionais (Gate 6/7 com auto-dispatch)
    hookTimeout: 30000,
    env: loadClientEnv(mode),
    server: {
      deps: {
        external: [
          /scripts[\\/]security[\\/]supabase-auth-hibp\.mjs$/,
          /scripts[\\/]security[\\/]supabase-postgis-owner-preflight\.mjs$/,
          /scripts[\\/]security[\\/]lgpd-purge-policy\.mjs$/,
        ],
      },
    },
    exclude: [
      "**/node_modules/**",
      "**/dist/**",
      "**/tmp/**",
      "tmp/**",
      "**/.{idea,git,cache,output,temp}/**",
      "**/{karma,rollup,webpack,vite,vitest,jest,ava,babel,nyc,cypress,tsup,build}.config.*",
      "e2e/**",
      "tests/e2e/**",
    ],
    coverage: {
      provider: "v8",
      reporter: ["text", "json", "html"],
      exclude: [
        "node_modules/",
        "tests/setup.ts",
        "**/*.d.ts",
        "**/*.config.*",
        "**/dist/**",
      ],
      // Sem thresholds aqui: o gate real é `npm run test:coverage`
      // (tools/release/run-coverage.mjs), com seleção unitária pura dos
      // roots ativos e pisos medidos. Os antigos 80% globais nunca foram
      // executados por script nenhum e reprovariam qualquer seleção real.
    },
  },
  resolve: {
    alias: {
      "@": resolve(__dirname, "./src"),
    },
  },
}));
