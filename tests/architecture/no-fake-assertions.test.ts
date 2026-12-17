import { readdirSync, readFileSync, statSync } from 'node:fs';
import { extname, join, relative } from 'node:path';
import { describe, expect, it } from 'vitest';

const ROOT = process.cwd();
const TEST_EXTENSIONS = new Set(['.ts', '.tsx', '.js', '.jsx', '.mjs', '.cjs']);
const FAKE_ASSERTION = ['expect(true)', 'toBe(true)'].join('.');

function collectFiles(directory: string): string[] {
  const files: string[] = [];

  for (const entry of readdirSync(directory)) {
    const absolute = join(directory, entry);
    const stat = statSync(absolute);

    if (stat.isDirectory()) {
      if (['node_modules', '.git', 'dist', 'build', '.next'].includes(entry)) continue;
      files.push(...collectFiles(absolute));
      continue;
    }

    if (TEST_EXTENSIONS.has(extname(entry))) files.push(absolute);
  }

  return files;
}

function activeTestFiles(): string[] {
  const roots = [join(ROOT, 'tests'), join(ROOT, 'src')];
  return roots
    .flatMap((root) => collectFiles(root))
    .filter((file) => /(?:\.test\.|\.spec\.|__tests__)/.test(file));
}

// Onda 27 (QA transversal): falso-verde e2e. No tip efaa193e7 havia 9
// specs *debug* no testDir oficial; 6 sem nenhuma asserção (só console.log)
// e 5 com porta hardcoded localhost:8081, divergente do baseURL SSOT do
// playwright.config.ts (127.0.0.1:8099) — ou falhavam no goto (ruído) ou
// passavam sem provar nada. Os 5 debug da raiz (zero asserção, porta errada,
// zero referências no repo) foram removidos neste patch. Os 4 debug de
// education restantes ficam nomeados abaixo como teto que só encolhe:
// remover um deles passa; criar debug novo, spec e2e sem asserção ou porta
// hardcoded nova reprova nomeado. A remoção dos 4 restantes exige tocar o
// testMatch do projeto education-authenticated no playwright.config.ts
// (mesmo arquivo do patch QA onda 14) — decisão/janela, não presumida aqui.
const DEBUG_E2E_CEILING = new Set([
  'tests/e2e/education/education-cookie-debug.spec.ts',
  'tests/e2e/education/education-dashboard-debug.spec.ts',
  'tests/e2e/education/education-debug.spec.ts',
  'tests/e2e/education/education-network-debug.spec.ts',
]);
// Único spec e2e sem asserção que resta após a remoção dos 5 da raiz.
const ZERO_ASSERTION_E2E_CEILING = new Set([
  'tests/e2e/education/education-dashboard-debug.spec.ts',
]);
const ASSERTION_CALL = /\bexpect\w*\s*[.(]|\bassert\w*\s*\(/;
const HARDCODED_LOCAL_PORT = /\b(?:localhost|127\.0\.0\.1):\d+/;

function e2eSpecFiles(): string[] {
  return collectFiles(join(ROOT, 'tests', 'e2e'))
    .filter((file) => /\.spec\.(?:ts|tsx|js|jsx|mjs|cjs)$/.test(file))
    .map((file) => relative(ROOT, file).replace(/\\/g, '/'))
    .sort();
}

function e2eSpecBody(path: string): string {
  // Imports fora: `import { expect }` não é asserção executada.
  return readFileSync(join(ROOT, path), 'utf8').replace(/^import.*$/gm, '');
}

describe('active test integrity', () => {
  it('does not allow unconditional true assertions to certify behavior', () => {
    const offenders = activeTestFiles()
      .filter((file) => readFileSync(file, 'utf8').includes(FAKE_ASSERTION))
      .map((file) => relative(ROOT, file).replace(/\\/g, '/'));

    expect(offenders).toEqual([]);
  });

  it('keeps debug e2e specs inside the named ceiling that only shrinks', () => {
    const offenders = e2eSpecFiles().filter(
      (path) => path.includes('debug') && !DEBUG_E2E_CEILING.has(path),
    );

    expect(offenders).toEqual([]);
  });

  it('does not let a new e2e spec pass with zero assertions', () => {
    const offenders = e2eSpecFiles().filter(
      (path) =>
        !ASSERTION_CALL.test(e2eSpecBody(path)) &&
        !ZERO_ASSERTION_E2E_CEILING.has(path),
    );

    expect(offenders).toEqual([]);
  });

  it('keeps the e2e base URL single-sourced in playwright.config.ts', () => {
    const offenders = e2eSpecFiles().filter((path) =>
      HARDCODED_LOCAL_PORT.test(e2eSpecBody(path)),
    );

    expect(offenders).toEqual([]);
  });
});
