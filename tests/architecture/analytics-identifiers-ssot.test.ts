import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const ROOT = process.cwd();
const SSOT = "src/core/privacy/analyticsIdentifiers.ts";

function walk(dir: string): string[] {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) return walk(p);
    return /\.(ts|tsx)$/.test(e.name) ? [p] : [];
  });
}

describe("analytics identifiers SSOT", () => {
  it("literais das chaves só vivem no módulo SSOT", () => {
    const files = walk(path.join(ROOT, "src"));
    expect(files.length).toBeGreaterThan(500);
    const offenders = files
      .map((f) => path.relative(ROOT, f).split(path.sep).join("/"))
      .filter((rel) => rel !== SSOT && !/\.(test|spec)\.tsx?$/.test(rel))
      .filter((rel) => {
        const src = fs.readFileSync(path.join(ROOT, rel), "utf8");
        return src.includes('"analytics_session_id"') ||
          src.includes('"education_session_id"') ||
          src.includes("'education_session_id'");
      });
    expect(offenders).toEqual([]);
    const ssot = fs.readFileSync(path.join(ROOT, SSOT), "utf8");
    expect(ssot).toContain("clearFirstPartyAnalyticsIdentifiers");
  });
});
