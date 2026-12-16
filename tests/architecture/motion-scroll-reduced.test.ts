import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const ROOT = process.cwd();
const SRC = path.join(ROOT, "src");
const SSOT = path.normalize("src/shared/components/motion/reducedMotion.ts");

function collectSourceFiles(directory: string): string[] {
  return fs.readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
    const absolute = path.join(directory, entry.name);
    if (entry.isDirectory()) return collectSourceFiles(absolute);
    return /\.(?:ts|tsx)$/.test(entry.name) ? [absolute] : [];
  });
}

const isSpec = (relative: string) => /\.(?:spec|test)\.tsx?$/.test(relative);

describe("rolagem programatica respeita movimento reduzido", () => {
  it("nenhum sitio declara behavior smooth literal fora do SSOT", () => {
    // O behavior explicito vence o scroll-behavior:auto !important da
    // media query em accessibility-core.css; literal "smooth" ignora
    // a preferencia. Rolagem programatica usa scrollBehavior().
    const offenders = collectSourceFiles(SRC)
      .map((absolute) => ({
        relative: path.normalize(path.relative(ROOT, absolute)),
        source: fs.readFileSync(absolute, "utf8"),
      }))
      .filter(
        ({ relative, source }) =>
          relative !== SSOT &&
          !isSpec(relative) &&
          /behavior:\s*(["'])smooth\1/.test(source),
      )
      .map(({ relative }) => relative);

    expect(offenders).toEqual([]);
  });

  it("SSOT le a media query a cada chamada, sem React nem framer-motion", () => {
    const source = fs.readFileSync(path.join(ROOT, SSOT), "utf8");
    expect(source).toContain('"(prefers-reduced-motion: reduce)"');
    expect(source).toContain("export function scrollBehavior()");
    expect(source).not.toMatch(/from\s+["']react["']/);
    expect(source).not.toMatch(/from\s+["']framer-motion["']/);
  });
});
