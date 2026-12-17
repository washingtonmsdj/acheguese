import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const ROOT = process.cwd();

// Carros-chefes (mobilidade, comunidade, gastronomia): vendor pesado
// de interacao (QR, mapa, chart, carousel, calendario, compressao de
// imagem, clustering) so pode entrar por import dinamico/lazy. Import
// estatico coloca o vendor no chunk da pagina mesmo para quem nunca
// abre o dialogo de compartilhar, gera QR ou ve o mapa.
const HEAVY_INTERACTION_VENDORS = [
  "qrcode",
  "qrcode.react",
  "maplibre-gl",
  "recharts",
  "embla-carousel-react",
  "react-day-picker",
  "browser-image-compression",
  "supercluster",
];

const FLAGSHIP_ROOTS = [
  "src/modules/mobility",
  "src/modules/community-events",
  "src/modules/community-feed",
  "src/modules/business/gastronomy",
  "src/core/community-feed",
  "src/core/community",
];

function walk(directory: string, out: string[] = []): string[] {
  if (!fs.existsSync(directory)) return out;
  for (const entry of fs.readdirSync(directory, { withFileTypes: true })) {
    const absolute = path.join(directory, entry.name);
    if (entry.isDirectory()) walk(absolute, out);
    else if (/\.(?:ts|tsx)$/.test(entry.name)) out.push(absolute);
  }
  return out;
}

function isTestFile(file: string): boolean {
  return /(?:__tests__|\.(?:spec|test)\.tsx?$)/.test(file);
}

describe("flagship heavy lazy boundary", () => {
  it("no static heavy interaction vendor import in flagship modules", () => {
    const offenders: string[] = [];
    for (const root of FLAGSHIP_ROOTS) {
      for (const file of walk(path.join(ROOT, root))) {
        if (isTestFile(file)) continue;
        const source = fs.readFileSync(file, "utf8");
        for (const vendor of HEAVY_INTERACTION_VENDORS) {
          const escaped = vendor.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
          const staticImport = new RegExp(
            `import\\s+(?!type\\b)[^;]*?from\\s+["']${escaped}(?:/[^"']*)?["']`,
          );
          const sideEffectImport = new RegExp(
            `import\\s+["']${escaped}(?:/[^"']*)?["']`,
          );
          if (staticImport.test(source) || sideEffectImport.test(source)) {
            offenders.push(`${path.relative(ROOT, file)} (${vendor})`);
          }
        }
      }
    }
    expect(offenders).toEqual([]);
  });

  it("flagship modules import maps by file, never through the core/maps barrel", () => {
    const offenders: string[] = [];
    for (const root of FLAGSHIP_ROOTS) {
      for (const file of walk(path.join(ROOT, root))) {
        if (isTestFile(file)) continue;
        const source = fs.readFileSync(file, "utf8");
        if (/from\s+["']@\/core\/maps["']/.test(source)) {
          offenders.push(path.relative(ROOT, file));
        }
      }
    }
    expect(offenders).toEqual([]);
  });
});
