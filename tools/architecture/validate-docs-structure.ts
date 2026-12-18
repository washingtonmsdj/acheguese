#!/usr/bin/env node
/**
 * Validate documentation placement in repository root.
 *
 * Policy (docs/DECISIONS.md D-013):
 * - Allow only README.md and SECURITY.md in root.
 * - All other markdown files must live under docs/ or module folders.
 *
 * Fail-closed (onda 290B): rodar fora da raiz do repo (cwd errado,
 * checkout parcial/vazio) aprovava sem validar nada — 0 markdown na
 * raiz era "valid" mesmo sem README/SECURITY/docs. Os canonicos sao
 * obrigatorios como arquivos regulares e docs/ como diretorio real;
 * symlink .md/.mdx na raiz tambem reprova (entry.isFile() e falso
 * para symlink, entao o bypass era invisivel para a varredura).
 */

import { readdirSync, type Dirent } from "fs";

const rootDir = process.cwd();

const ALLOWED_ROOT_MARKDOWN = new Set([
  "README.md",
  "SECURITY.md",
]);
const MARKDOWN_EXTENSIONS = new Set([".md", ".mdx"]);

function hasMarkdownExtension(name: string): boolean {
  const lower = name.toLowerCase();
  return Array.from(MARKDOWN_EXTENSIONS).some((ext) => lower.endsWith(ext));
}

function isRegularFile(entry: Dirent | undefined): boolean {
  return Boolean(entry?.isFile() && !entry.isSymbolicLink());
}

function isRealDirectory(entry: Dirent | undefined): boolean {
  return Boolean(entry?.isDirectory() && !entry.isSymbolicLink());
}

function main(): void {
  let entries: Dirent[];
  try {
    entries = readdirSync(rootDir, { withFileTypes: true });
  } catch (error) {
    console.error(
      `Root docs structure violation: cannot read repository root ${rootDir}: ${
        error instanceof Error ? error.message : String(error)
      }`,
    );
    process.exit(1);
  }

  const byName = new Map(entries.map((entry) => [entry.name, entry]));
  const violations: string[] = [];

  // Canonicos obrigatorios: sem eles nao e a raiz do repo (ou o
  // checkout esta parcial) e aprovar seria verde vacuo.
  for (const name of ALLOWED_ROOT_MARKDOWN) {
    if (!isRegularFile(byName.get(name))) {
      violations.push(`${name} (canonico ausente ou nao e arquivo regular)`);
    }
  }
  if (!isRealDirectory(byName.get("docs"))) {
    violations.push("docs/ (diretorio canonico ausente ou nao e diretorio real)");
  }

  for (const entry of entries) {
    if (!hasMarkdownExtension(entry.name)) continue;
    if (ALLOWED_ROOT_MARKDOWN.has(entry.name)) continue;
    // Qualquer entrada markdown fora da allowlist reprova: arquivo,
    // symlink (inclusive quebrado) ou diretorio com nome .md/.mdx.
    violations.push(entry.name);
  }

  if (violations.length === 0) {
    console.log(
      "Root docs structure is valid (README.md + SECURITY.md regulares, docs/ presente).",
    );
    return;
  }

  console.error("Root docs structure violation: markdown files found outside policy.");
  for (const file of violations.sort()) {
    console.error(`- ${file}`);
  }

  console.error(
    "\nAllowed in root: README.md, SECURITY.md",
  );
  console.error("Move active markdown files to docs/ or to the owning module folder.");
  process.exit(1);
}

main();
