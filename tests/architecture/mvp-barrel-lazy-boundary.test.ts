import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const ROOT = process.cwd();
const read = (relativePath: string) =>
  fs.readFileSync(path.join(ROOT, relativePath), "utf8");

// Vendors pesados com chunk proprio no vite.config: um `export *` de
// arquivo que importa um deles coloca o vendor no grafo estatico de
// qualquer consumidor do barrel, furando a fronteira lazy da rota.
const HEAVY_VENDORS = [
  "maplibre-gl",
  "recharts",
  "qrcode",
  "embla-carousel",
  "react-day-picker",
  "@sentry/",
  "powerbi",
];

const BARREL_ROOTS = [
  "src/modules/business",
  "src/modules/professionals",
  "src/modules/community-events",
  "src/shared",
];

function walk(directory: string, out: string[] = []): string[] {
  for (const entry of fs.readdirSync(directory, { withFileTypes: true })) {
    const absolute = path.join(directory, entry.name);
    if (entry.isDirectory()) walk(absolute, out);
    else if (/\.(?:ts|tsx)$/.test(entry.name)) out.push(absolute);
  }
  return out;
}

function resolveTarget(barrel: string, specifier: string): string | null {
  const base = specifier.startsWith("@/")
    ? path.join(ROOT, "src", specifier.slice(2))
    : path.resolve(path.dirname(barrel), specifier);
  for (const candidate of [
    `${base}.ts`,
    `${base}.tsx`,
    path.join(base, "index.ts"),
    path.join(base, "index.tsx"),
  ]) {
    if (fs.existsSync(candidate)) return candidate;
  }
  return null;
}

describe("MVP barrel lazy boundary", () => {
  it("no MVP/shared barrel star-reexports a heavy-vendor file", () => {
    const offenders: string[] = [];
    for (const root of BARREL_ROOTS) {
      for (const file of walk(path.join(ROOT, root))) {
        if (!/index\.tsx?$/.test(file)) continue;
        const source = fs.readFileSync(file, "utf8");
        for (const match of source.matchAll(
          /export\s+\*\s+from\s+["']([^"']+)["']/g,
        )) {
          const target = resolveTarget(file, match[1]);
          if (!target) continue;
          const targetSource = fs.readFileSync(target, "utf8");
          for (const vendor of HEAVY_VENDORS) {
            const pattern = new RegExp(
              `(?:from|import\\()\\s*["'][^"']*${vendor.replace("/", "\\/")}`,
            );
            if (pattern.test(targetSource)) {
              offenders.push(
                `${path.relative(ROOT, file)} -> ${path.relative(ROOT, target)} (${vendor})`,
              );
            }
          }
        }
      }
    }
    expect(offenders).toEqual([]);
  });

  it("keeps heavy UI primitives out of the ui and components barrels", () => {
    const uiBarrel = read("src/shared/components/ui/index.ts");
    expect(uiBarrel).not.toMatch(
      /export\s+\*\s+from\s+["']\.\/(?:chart|calendar|carousel)["']/,
    );
    const componentsBarrel = read("src/shared/components/index.ts");
    expect(componentsBarrel).not.toMatch(
      /export\s+\*\s+from\s+["']\.\/ui["']/,
    );
  });

  it("src imports UI/hooks by file, never through the shared barrels", () => {
    const offenders: string[] = [];
    for (const file of walk(path.join(ROOT, "src"))) {
      const source = fs.readFileSync(file, "utf8");
      if (
        /from\s+["']@\/shared\/(?:components\/ui|components|hooks)["']/.test(
          source,
        )
      ) {
        offenders.push(path.relative(ROOT, file));
      }
    }
    expect(offenders).toEqual([]);
  });
});
