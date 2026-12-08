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
});
