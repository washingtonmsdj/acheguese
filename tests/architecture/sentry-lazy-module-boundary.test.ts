import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const ROOT = process.cwd();
const read = (relativePath: string) =>
  fs.readFileSync(path.join(ROOT, relativePath), "utf8");

describe("Sentry lazy module boundary", () => {
  it("keeps runtime consumers on the lightweight client bridge", () => {
    const consumers = [
      "src/shared/components/errors/ErrorBoundary.tsx",
      "src/shared/config/reactQuery.config.ts",
      "src/shared/utils/errorTracking.ts",
      "src/shared/utils/logger.ts",
      "src/shared/utils/webVitalsSentryReporter.ts",
    ];

    for (const file of consumers) {
      const source = read(file);
      expect(source, file).toContain("@/shared/config/sentryClient");
      expect(source, file).not.toMatch(
        /from\s+["']@\/shared\/config\/sentry\.config["']/,
      );
    }
  });

  it("keeps shared logger callsites static instead of creating ineffective lazy edges", () => {
    const consumers = [
      "src/shared/utils/deferredInit.ts",
      "src/core/maps/components/v3/MapLibrePassiveRuntime.tsx",
    ];

    for (const file of consumers) {
      const source = read(file);
      expect(source, file).toContain(
        'import { logger } from "@/shared/utils/logger";',
      );
      expect(source, file).not.toContain('import("@/shared/utils/logger")');
    }
  });

  it("loads the Sentry configuration through one cached dynamic import", () => {
    const bridge = read("src/shared/config/sentryClient.ts");

    expect(bridge).toContain(
      'type SentryModule = typeof import("./sentry.config")',
    );
    expect(bridge).toContain('import("./sentry.config")');
    expect(bridge).toContain("sentryModulePromise ??=");
    expect(bridge).toContain("sentryModulePromise = null");
    expect(bridge).not.toMatch(
      /from\s+["']\.\/sentry\.config["']/,
    );
  });

  it("keeps Session Replay code out of the always-downloaded Sentry chunk", () => {
    const sentry = read("src/shared/config/sentry.config.ts");
    const replay = read("src/shared/config/sentryReplay.ts");
    const vite = read("vite.config.ts");

    // The integration factory lives only in the lazy module; the config
    // reaches it through a dynamic import and registers it on demand.
    expect(sentry).not.toMatch(/replayIntegration\s*\(/);
    // A namespace import of @sentry/react would retain every integration
    // export (replay included) in vendor-sentry; the core facade lists
    // only the named functions the config actually uses.
    expect(sentry).not.toMatch(/import\(\s*["']@sentry\/react["']\s*\)/);
    expect(sentry).toMatch(/import\(\s*["']\.\/sentryCore["']\s*\)/);
    const core = read("src/shared/config/sentryCore.ts");
    expect(core).not.toContain("replayIntegration");
    expect(core).not.toContain("getReplay");
    expect(sentry).toMatch(/import\(\s*["']\.\/sentryReplay["']\s*\)/);
    expect(sentry).toMatch(/Sentry\.addIntegration\s*\(/);
    expect(replay).toMatch(/replayIntegration\s*\(\s*\{/);
    expect(replay).toContain("maskAllText: true");
    expect(replay).toContain("blockAllMedia: true");

    // Sampling is decided before the chunk loads, and revoking consent
    // never downloads it just to stop a replay that never started.
    expect(sentry.indexOf('optionalReplayMode === "off"')).toBeLessThan(
      sentry.indexOf("loadOptionalReplayController(Sentry)"),
    );
    expect(sentry).toContain(
      "if (!optionalReplayRecording || !optionalReplayController) return;",
    );

    // The replay packages get their own manual chunk, checked before the
    // generic @sentry rule that would pull them back into vendor-sentry.
    expect(vite).toContain('"vendor-sentry-replay"');
    expect(vite.indexOf("@sentry-internal/replay")).toBeLessThan(
      vite.indexOf('id.includes("@sentry")'),
    );
  });

  it("keeps explicit initialization on deferred bootstrap paths", () => {
    const main = read("src/main.tsx");
    const bootstrapBoundary = read(
      "src/app/components/BootstrapErrorBoundary.tsx",
    );

    expect(main).toContain('import("./shared/config/sentry.config.ts")');
    expect(bootstrapBoundary).toContain(
      'import("@/shared/config/sentry.config")',
    );
  });

  it("keeps the shared config barrel from re-exporting the Sentry config", () => {
    // A barrel re-export would pull sentry.config into the static graph
    // of any barrel consumer, defeating the lazy bridge even though no
    // consumer imports the barrel today.
    const barrel = read("src/shared/config/index.ts");
    expect(barrel).not.toMatch(/export\s+[^;]*from\s+["']\.\/sentry/);
    expect(barrel).not.toMatch(/@sentry\//);
  });

  it("has no static import of sentry.config/core/replay anywhere in src", () => {
    const offenders: string[] = [];
    const walk = (directory: string): void => {
      for (const entry of fs.readdirSync(directory, {
        withFileTypes: true,
      })) {
        const absolute = path.join(directory, entry.name);
        if (entry.isDirectory()) walk(absolute);
        else if (/\.(?:ts|tsx)$/.test(entry.name)) {
          const source = fs.readFileSync(absolute, "utf8");
          if (
            /(?:^|\n)\s*import\s+(?!type\b)[^;]*?from\s+["'][^"']*sentry(?:\.config|Core|Replay)["']/.test(
              source,
            ) ||
            /(?:^|\n)\s*import\s+(?!type\b)[^;]*?from\s+["']@sentry\//.test(
              source,
            )
          ) {
            // The facade modules themselves are the only static SDK
            // importers, and both are reached only via dynamic import.
            const relative = path.relative(ROOT, absolute).split(path.sep).join("/");
            if (
              relative !== "src/shared/config/sentryCore.ts" &&
              relative !== "src/shared/config/sentryReplay.ts"
            ) {
              offenders.push(relative);
            }
          }
        }
      }
    };
    walk(path.join(ROOT, "src"));
    expect(offenders).toEqual([]);
  });
});
