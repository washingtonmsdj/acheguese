#!/usr/bin/env node
/**
 * Validate documentation placement in repository root.
 *
 * Policy (docs/DECISIONS.md D-013):
 * - The permanent root documentation is exactly README.md and SECURITY.md.
 * - All other markdown files must live under docs/ or module folders.
 *
 * Fail-closed: the root is derived from this file (never the cwd, so running
 * from another folder cannot scan the wrong tree and pass), the two allowed
 * files must exist as regular files (a missing/empty tree, a directory or a
 * symlink named README.md is a violation, not a pass), and any other root
 * entry whose name is markdown-like is a violation whatever its type
 * (regular file, symlink, directory, broken symlink) and whatever markdown
 * extension spelling it uses (.md/.mdx/.markdown/.mdown/.mkd/.mkdn/.mdwn,
 * any case, with trailing dots/spaces that some filesystems strip).
 */

import { lstatSync, readdirSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

export const ALLOWED_ROOT_MARKDOWN = ["README.md", "SECURITY.md"] as const;

const MARKDOWN_EXTENSIONS = [
  ".md",
  ".mdx",
  ".markdown",
  ".mdown",
  ".mkd",
  ".mkdn",
  ".mdwn",
];

export function hasMarkdownExtension(name: string): boolean {
  // Trailing dots/spaces are stripped by some filesystems (Windows), so
  // "NOTES.md." and "NOTES.md " are the same document there as "NOTES.md".
  const normalized = name.replace(/[. ]+$/, "").toLowerCase();
  return MARKDOWN_EXTENSIONS.some((ext) => normalized.endsWith(ext));
}

export function collectViolations(rootDir: string): string[] {
  let names: string[];
  try {
    names = readdirSync(rootDir);
  } catch {
    return [`root directory is missing or unreadable: ${rootDir}`];
  }

  const violations: string[] = [];
  const allowed = new Set<string>(ALLOWED_ROOT_MARKDOWN);

  for (const name of ALLOWED_ROOT_MARKDOWN) {
    let isRegularFile = false;
    try {
      // lstat, not stat: a symlink named README.md is not the document.
      isRegularFile = lstatSync(join(rootDir, name)).isFile();
    } catch {
      isRegularFile = false;
    }
    if (!isRegularFile) {
      violations.push(`${name} (canonico ausente ou nao e arquivo regular)`);
    }
  }

  let docsIsRealDirectory = false;
  try {
    docsIsRealDirectory = lstatSync(join(rootDir, "docs")).isDirectory();
  } catch {
    docsIsRealDirectory = false;
  }
  if (!docsIsRealDirectory) {
    violations.push("docs/ (diretorio canonico ausente ou nao e diretorio real)");
  }

  for (const name of names.sort()) {
    if (allowed.has(name)) continue;
    if (hasMarkdownExtension(name)) {
      violations.push(name);
    }
  }

  return violations;
}

function main(): void {
  // Arg opcional e so para fixture de teste; sem arg, raiz deste arquivo.
  const rootDir = process.argv[2]
    ? resolve(process.argv[2])
    : resolve(dirname(fileURLToPath(import.meta.url)), "../..");
  const violations = collectViolations(rootDir);

  if (violations.length === 0) {
    console.log(
      "Root docs structure is valid (README.md + SECURITY.md regulares, docs/ presente).",
    );
    return;
  }

  console.error("Root docs structure violation: markdown files found outside policy.");
  for (const violation of violations) {
    console.error(`- ${violation}`);
  }
  console.error("\nAllowed in root: README.md, SECURITY.md");
  console.error("Move active markdown files to docs/ or to the owning module folder.");
  process.exit(1);
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main();
}
