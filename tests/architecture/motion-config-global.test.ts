import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const ROOT = process.cwd();
const SRC = path.join(ROOT, "src");
const PROVIDER = path.normalize(
  "src/shared/components/motion/AppMotionProvider.tsx",
);

function collectSourceFiles(directory: string): string[] {
  return fs.readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
    const absolute = path.join(directory, entry.name);
    if (entry.isDirectory()) return collectSourceFiles(absolute);
    return /\.(?:ts|tsx)$/.test(entry.name) ? [absolute] : [];
  });
}

function read(relative: string): string {
  return fs.readFileSync(path.join(ROOT, relative), "utf8");
}

describe("MotionConfig global de movimento reduzido", () => {
  it("provider unico usa reducedMotion=user, nunca never/always", () => {
    const provider = read(PROVIDER);
    expect(provider).toContain("<MotionConfig reducedMotion=\"user\">");
    expect(provider).not.toContain('reducedMotion="never"');
    expect(provider).not.toContain('reducedMotion="always"');
  });

  it("nenhuma outra superficie declara MotionConfig proprio", () => {
    const offenders = collectSourceFiles(SRC)
      .map((absolute) => ({
        relative: path.normalize(path.relative(ROOT, absolute)),
        source: fs.readFileSync(absolute, "utf8"),
      }))
      .filter(
        ({ relative, source }) =>
          relative !== PROVIDER && /<MotionConfig[\s>]/.test(source),
      )
      .map(({ relative }) => relative);

    expect(offenders).toEqual([]);
  });

  it("os dois shells lazy montam o provider", () => {
    for (const shell of [
      "src/app/components/PublicRuntimeShell.tsx",
      "src/app/components/FullAppRuntimeShell.tsx",
    ]) {
      const source = read(shell);
      expect(source, shell).toContain("<AppMotionProvider>");
      expect(source, shell).toContain("</AppMotionProvider>");
    }
  });

  it("entrada critica nao importa framer-motion nem o provider", () => {
    // Importar na entrada puxaria o vendor-motion inteiro para a
    // carga critica da raiz publica enxuta (onda 175).
    for (const entry of [
      "src/main.tsx",
      "src/App.tsx",
      "src/app/components/AppRuntime.tsx",
      "src/app/components/RoutedAppRuntime.tsx",
    ]) {
      const source = read(entry);
      expect(source, entry).not.toContain("framer-motion");
      expect(source, entry).not.toContain("AppMotionProvider");
    }
  });

  it("vite isola o MotionConfig do vendor-motion com chunk proprio", () => {
    const vite = read("vite.config.ts");
    expect(vite).toContain('"vendor-motion-config"');
    expect(vite).toContain('"vendor-motion"');
    // O carve-out precisa vir antes da regra geral do vendor-motion.
    expect(vite.indexOf('"vendor-motion-config"')).toBeLessThan(
      vite.lastIndexOf('"vendor-motion"'),
    );
    // Teto pequeno no budget: chunk de config grande = regressao.
    const budget = read("tools/release/validate-bundle-budget.mjs");
    expect(budget).toContain('"vendor-motion-config"');
  });

  it("provider importa so MotionConfig, sem arrastar vendor-motion", () => {
    // Qualquer outro simbolo (motion, AnimatePresence, hooks) no
    // provider puxaria o vendor-motion inteiro para os shells lazy,
    // furando o carve-out vendor-motion-config.
    const provider = read(PROVIDER);
    expect(provider).toMatch(
      /import\s*\{\s*MotionConfig\s*\}\s*from\s*["']framer-motion["']/,
    );
    expect(provider).not.toMatch(
      /import\s*\{[^}]*\b(?:motion|AnimatePresence|useReducedMotion|LazyMotion)\b[^}]*\}\s*from\s*["']framer-motion["']/,
    );
  });
});
