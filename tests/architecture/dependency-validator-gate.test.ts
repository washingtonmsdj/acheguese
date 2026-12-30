import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";

import {
  buildDependencyGraph,
  extractSpecifiers,
  getLayer,
  normalizeSpecifierTarget,
  validateDependencyRules,
} from "../../tools/architecture/validate-dependencies";

const roots: string[] = [];

function fixture(files: Record<string, string>): string {
  const root = mkdtempSync(join(tmpdir(), "dep-gate-"));
  roots.push(root);
  const src = join(root, "src");
  mkdirSync(src, { recursive: true });
  for (const [path, content] of Object.entries(files)) {
    const full = join(src, path);
    mkdirSync(dirname(full), { recursive: true });
    writeFileSync(full, content);
  }
  return src;
}

function violations(files: Record<string, string>): string[] {
  return validateDependencyRules(buildDependencyGraph(fixture(files))).errors;
}

afterEach(() => {
  for (const root of roots.splice(0)) rmSync(root, { recursive: true, force: true });
});

describe("dependency validator gate (onda 319B)", () => {
  it("catches every specifier form, not only static alias imports", () => {
    const errors = violations({
      "app/thing.ts": "export const a = 1;\n",
      "shared/s.ts": [
        "import { a } from '../app/thing';",
        "export { a } from '@/app/thing';",
        "const c = () => import('@/app/thing');",
        "const d = require('@/app/thing');",
        "import{a}from'@/app/thing';",
        "const e = () => import('@/app/' + 'thing');",
        "const f = () => import(`@/app/thing`);",
        "export const g = [c, d, e, f];",
      ].join("\n"),
    });
    expect(errors).toHaveLength(7);
    expect(errors.every((e) => e.includes("shared/s.ts"))).toBe(true);
  });

  it("resolves traversal and extension/index spellings before judging", () => {
    const errors = violations({
      "app/thing.ts": "export const a = 1;\n",
      "shared/s.ts": [
        "import { a } from '@/shared/../app/thing.ts';",
        "import { a as b } from '@/core/infrastructure/supabase.ts';",
        "import { a as c } from '@/integrations/supabase/supabase';",
        "export const g = [a, b, c];",
      ].join("\n"),
    });
    expect(errors).toHaveLength(3);
    expect(normalizeSpecifierTarget("@/shared/../app/thing.ts", "shared/s.ts")).toBe("app/thing");
  });

  it("classifies by first segment and scans .mts/.js files", () => {
    expect(getLayer("core/app/spoof.ts")).toBe("core");
    expect(getLayer("shared/modules/x.ts")).toBe("shared");
    expect(getLayer("App.tsx")).toBe("app");
    expect(getLayer("styles/theme.ts")).toBe("shared");
    expect(getLayer("components/x.ts")).toBeNull();

    const errors = violations({
      "app/thing.ts": "export const a = 1;\n",
      "core/app/spoof.ts": "import { a } from '@/app/thing';\nexport const g = a;\n",
      "shared/evil.mts": "import { a } from '@/app/thing';\nexport const g = a;\n",
      "shared/evil.js": "import { a } from '@/app/thing';\nexport const g = a;\n",
    });
    expect(errors).toHaveLength(3);
  });

  it("fails closed on unverifiable, legacy, direct-supabase and cross-module forms", () => {
    const errors = violations({
      "modules/b/b.ts": "export const b = 1;\n",
      "modules/a/a.ts": [
        "import { b } from '../b/b';",
        "const name = '@/modules/b/b';",
        "const c = () => import(name);",
        "import { createClient } from '@supabase/supabase-js';",
        "import { x } from '@/components/legacy';",
        "export const g = [b, c, createClient, x];",
      ].join("\n"),
    });
    expect(errors.some((e) => e.includes("Cross-module"))).toBe(true);
    expect(errors.some((e) => e.includes("Unverifiable"))).toBe(true);
    expect(errors.some((e) => e.includes("Direct Supabase"))).toBe(true);
    expect(errors.some((e) => e.includes("Legacy import"))).toBe(true);
    expect(errors).toHaveLength(4);
  });

  it("does not let a comment marker inside a string hide an import", () => {
    const extracted = extractSpecifiers(
      "const url = 'https://example.com'; import { a } from '@/app/thing';\n" +
        "/* import { x } from '@/app/fake'; */\n",
    );
    expect(extracted.specifiers).toEqual(["@/app/thing"]);
  });

  it("throws on missing/empty src and unknown top-level instead of PASSED", () => {
    expect(() => buildDependencyGraph(join(tmpdir(), "dep-gate-absent-src"))).toThrow();
    expect(() => buildDependencyGraph(fixture({}))).toThrow(/empty graph/);
    expect(() =>
      buildDependencyGraph(fixture({ "components/x.ts": "export const x = 1;\n" })),
    ).toThrow(/Unknown top-level/);
  });

  it("keeps the clean control and sanctioned exceptions green", () => {
    const errors = violations({
      "shared/util.ts": "export const u = 1;\n",
      "core/x.ts": "import { u } from '@/shared/util';\nexport const g = u;\n",
      "app/config/launchScope.ts": "export const s = 1;\n",
      "core/y.ts": "import { s } from '../app/config/launchScope';\nexport const g = s;\n",
      "integrations/maps/index.ts": "export const setupDefaultProviders = () => {};\n",
      "app/shell.ts":
        "export const boot = () => import('@/integrations/maps');\n",
      "integrations/supabase/index.ts":
        "export { supabase } from './supabase';\n",
      "integrations/supabase/supabase.ts":
        "import { createClient } from '@supabase/supabase-js';\nexport const supabase = createClient;\n",
    });
    expect(errors).toEqual([]);
  });
});
