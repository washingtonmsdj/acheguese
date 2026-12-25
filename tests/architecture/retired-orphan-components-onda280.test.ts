import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const ROOT = process.cwd();

// Onda 280 (legados órfãos): componentes provados órfãos por import graph
// em efaa193 — 0 importadores, 0 rota, 0 referência em src/tests/scripts.
// SSOT sem legado: apagados, sem shim; este guard impede o retorno.
const RETIRED = [
  "src/core/tracking/components/ConnectionStatusBanner.tsx",
  "src/shared/components/routing/HandleRoute.tsx",
  "src/shared/components/routing/RouterInterceptor.tsx",
  "src/modules/guide/components/TouristPointHero.tsx",
  "src/modules/guide/components/TouristPointList.tsx",
] as const;

const RETIRED_SYMBOLS = [
  "ConnectionStatusBanner",
  "HandleRoute",
  "RouterInterceptor",
  "TouristPointHero",
  "TouristPointList",
] as const;

function* sourceFiles(dir: string): Generator<string> {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) yield* sourceFiles(full);
    else if (/\.(ts|tsx)$/.test(entry.name)) yield full;
  }
}

describe("retired orphan components (onda 280)", () => {
  it("keeps callerless legacy components deleted", () => {
    for (const relativePath of RETIRED) {
      expect(fs.existsSync(path.join(ROOT, relativePath)), relativePath).toBe(
        false,
      );
    }
  });

  it("does not reintroduce retired symbols anywhere in src", () => {
    const offenders: string[] = [];
    for (const file of sourceFiles(path.join(ROOT, "src"))) {
      const content = fs.readFileSync(file, "utf8");
      for (const symbol of RETIRED_SYMBOLS) {
        if (new RegExp(`\\b${symbol}\\b`).test(content)) {
          offenders.push(`${path.relative(ROOT, file)}: ${symbol}`);
        }
      }
    }
    expect(offenders).toEqual([]);
  });
});
