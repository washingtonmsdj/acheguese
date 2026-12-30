import { mkdtempSync, mkdirSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import {
  countLines,
  evaluateBudgets,
  type CriticalFileBudget,
} from "../../tools/architecture/validate-critical-file-sizes";

const roots: string[] = [];
afterEach(() => {
  for (const root of roots.splice(0)) rmSync(root, { recursive: true, force: true });
});

function fixture(content: string | Buffer, budget: Partial<CriticalFileBudget> = {}) {
  const root = mkdtempSync(join(tmpdir(), "critical-sizes-"));
  roots.push(root);
  const path = "src/Big.ts";
  mkdirSync(join(root, dirname(path)), { recursive: true });
  writeFileSync(join(root, path), content);
  return evaluateBudgets(root, [
    { path, maxLines: 180, severity: "error", ...budget },
  ]).results[0];
}

describe("countLines", () => {
  it("counts every TypeScript line terminator, not only \\n", () => {
    expect(countLines("a\rb\r")).toBe(2);
    expect(countLines("a\u2028b\u2029c")).toBe(3);
    expect(countLines("a\r\nb\r\n")).toBe(2);
  });

  it("does not invent a line after the trailing newline", () => {
    expect(countLines("")).toBe(0);
    expect(countLines("x\n".repeat(180))).toBe(180);
    expect(countLines("x\n".repeat(181))).toBe(181);
  });
});

describe("evaluateBudgets", () => {
  it("rejects thousands of lines joined by bare \\r or U+2028", () => {
    expect(fixture("const a=1;\r".repeat(5000)).status).toBe("ERROR");
    expect(fixture("const a=1;\u2028".repeat(5000)).status).toBe("ERROR");
  });

  it("rejects a minified one-liner via the byte budget", () => {
    const result = fixture("const a=1;".repeat(50000));
    expect(result.lines).toBe(1);
    expect(result.status).toBe("ERROR");
  });

  it("accepts a file exactly at budget with a final newline", () => {
    expect(fixture("x\n".repeat(180)).status).toBe("OK");
    expect(fixture("x\n".repeat(181)).status).toBe("ERROR");
  });

  it("warn severity softens only the line overage, not structural problems", () => {
    expect(fixture("x\n".repeat(500), { severity: "warn" }).status).toBe("WARN");
    expect(fixture("const a=1;".repeat(50000), { severity: "warn" }).status).toBe("ERROR");
  });

  it("fails closed on missing, directory, symlink, NUL and invalid UTF-8 targets", () => {
    const root = mkdtempSync(join(tmpdir(), "critical-sizes-"));
    roots.push(root);
    mkdirSync(join(root, "src/Dir.ts"), { recursive: true });
    writeFileSync(join(root, "src/stub.ts"), "export {};\n");
    symlinkSync("stub.ts", join(root, "src/Link.ts"));
    writeFileSync(join(root, "src/Nul.ts"), Buffer.from([0x61, 0x00, 0x62]));
    writeFileSync(join(root, "src/Bad.ts"), Buffer.from([0xff, 0xfe, 0x61]));
    const budgets = ["Missing.ts", "Dir.ts", "Link.ts", "Nul.ts", "Bad.ts"].map(
      (name): CriticalFileBudget => ({
        path: `src/${name}`,
        maxLines: 180,
        severity: "warn",
      }),
    );
    const { results } = evaluateBudgets(root, budgets);
    expect(results.map((r) => r.status)).toEqual([
      "ERROR",
      "ERROR",
      "ERROR",
      "ERROR",
      "ERROR",
    ]);
  });

  it("rejects a malformed budget table instead of passing silently", () => {
    const root = mkdtempSync(join(tmpdir(), "critical-sizes-"));
    roots.push(root);
    expect(evaluateBudgets(root, []).tableProblems.length).toBeGreaterThan(0);
    const bad = evaluateBudgets(root, [
      { path: "../outside.ts", maxLines: 0, severity: "error" },
      { path: "../outside.ts", maxLines: 10, severity: "error" },
    ]);
    expect(bad.tableProblems.length).toBeGreaterThanOrEqual(3);
  });
});
