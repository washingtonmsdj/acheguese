import {
  mkdirSync,
  mkdtempSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";

import {
  collectViolations,
  hasMarkdownExtension,
} from "../../tools/architecture/validate-docs-structure";

const roots: string[] = [];

function makeRoot(): string {
  const root = mkdtempSync(join(tmpdir(), "docs-structure-"));
  roots.push(root);
  writeFileSync(join(root, "README.md"), "# readme\n");
  writeFileSync(join(root, "SECURITY.md"), "# security\n");
  mkdirSync(join(root, "docs"));
  return root;
}

afterEach(() => {
  for (const root of roots.splice(0)) {
    rmSync(root, { recursive: true, force: true });
  }
});

describe("validate-docs-structure (D-013, fail-closed)", () => {
  it("accepts exactly README.md + SECURITY.md and non-markdown entries", () => {
    const root = makeRoot();
    writeFileSync(join(root, "package.json"), "{}\n");
    expect(collectViolations(root)).toEqual([]);
  });

  it("flags every markdown extension spelling, any case, trailing dot/space", () => {
    const root = makeRoot();
    const evasions = [
      "NOTES.md",
      "NOTES.MDX",
      "NOTES.markdown",
      "NOTES.mdown",
      "NOTES.mkd",
      "NOTES.mkdn",
      "NOTES.mdwn",
      "NOTES.md.",
      "NOTES.md ",
      "readme.md",
      ".hidden.md",
    ];
    // FS case-insensitive (Windows/Heavy) nao distingue readme.md de
    // README.md: a grafia minuscula so e evasao onde ela coexiste.
    const applicable =
      process.platform === "win32"
        ? evasions.filter((name) => name !== "readme.md")
        : evasions;
    for (const name of applicable) writeFileSync(join(root, name), "x\n");
    expect(collectViolations(root).sort()).toEqual([...applicable].sort());
  });

  it("flags markdown-named symlinks, broken symlinks and directories", () => {
    const root = makeRoot();
    symlinkSync(join(root, "README.md"), join(root, "LINK.md"));
    symlinkSync(join(root, "does-not-exist"), join(root, "BROKEN.md"));
    mkdirSync(join(root, "DIR.md"));
    expect(collectViolations(root).sort()).toEqual([
      "BROKEN.md",
      "DIR.md",
      "LINK.md",
    ]);
  });

  it("requires the allowed files as regular files (missing/dir/symlink fails)", () => {
    const empty = mkdtempSync(join(tmpdir(), "docs-structure-"));
    roots.push(empty);
    // README.md + SECURITY.md + docs/ canonicos ausentes.
    expect(collectViolations(empty)).toHaveLength(3);

    const root = makeRoot();
    rmSync(join(root, "README.md"));
    mkdirSync(join(root, "README.md"));
    rmSync(join(root, "SECURITY.md"));
    symlinkSync(join(root, "package.json"), join(root, "SECURITY.md"));
    const violations = collectViolations(root);
    expect(violations).toHaveLength(2);
    expect(violations[0]).toContain("README.md");
    expect(violations[1]).toContain("SECURITY.md");
  });

  it("fails closed on a missing root instead of passing an empty scan", () => {
    const violations = collectViolations(join(tmpdir(), "docs-structure-absent-xyz"));
    expect(violations).toHaveLength(1);
    expect(violations[0]).toContain("missing or unreadable");
  });

  it("hasMarkdownExtension does not flag non-markdown names", () => {
    for (const name of ["index.html", "notes.md.txt", "md", "a.mdown.bak"]) {
      expect(hasMarkdownExtension(name)).toBe(false);
    }
  });
});
