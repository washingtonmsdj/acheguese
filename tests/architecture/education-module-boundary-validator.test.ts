import { mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { describe, expect, it } from "vitest";

import {
  analyzeIntegrationAccess,
  collectViolations,
} from "../../tools/architecture/validate-education-module-boundaries";

const MODULE_FILE = "src/modules/business/education/services/feature.ts";

describe("education module boundary validator (fail-closed)", () => {
  it("catches every integrations/supabase-js spelling that used to pass", () => {
    const evasions = [
      'import { supabase } from "../../../../integrations/supabase/client";',
      'import "@/integrations/supabase/client";',
      'export { x } from "@/integrations/supabase/client";',
      'export * from "../../../../integrations/supabase";',
      'const m = require("@/integrations/supabase/client");',
      'const m = require("@supabase/supabase-js");',
      'const p = "@/integrations/supabase/client"; export const load = () => import(p);',
      "export const load = () => import(`@/integrations/supabase/client`);",
      'export const load = () => import("@/integrations/" + "supabase/client");',
      'import { supabase } from /* c */ "@/integrations/supabase/client";',
      'import { supabase } from "@/integrations\\\\supabase\\\\client";',
      'import { supabase } from "@/integrations/supabase/client.ts?x=1";',
      'import { createClient } from "@supabase/supabase-js/dist/index";',
      'const CFG = { path: "@/integrations/supabase/client" }; export const load = () => import(CFG.path);',
      'import { type Json, supabase } from "@/integrations/supabase";',
      "export const load = (name: string) => import(name);",
    ];
    for (const source of evasions) {
      expect(analyzeIntegrationAccess(MODULE_FILE, source), source).not.toEqual([]);
    }
  });

  it("keeps type-only imports, mocks, comments/strings and core owner legitimate", () => {
    const legitimate = [
      'import type { Json } from "@/integrations/supabase";',
      'import { type Json } from "@/integrations/supabase";',
      'export type { Json } from "@/integrations/supabase";',
      'vi.mock("@/integrations/supabase", () => ({}));',
      '// migrated off @supabase/supabase-js; persistence lives in core',
      'export const hint = "@supabase/supabase-js is forbidden here";',
      '// import { supabase } from "@/integrations/supabase/client";',
      'import { getSchoolStageOptions } from "@/core/education/constants/schoolStageOptions";',
      'import { helper } from "../utils/helper";',
    ];
    for (const source of legitimate) {
      expect(analyzeIntegrationAccess(MODULE_FILE, source), source).toEqual([]);
    }
  });

  it("walk is fail-closed: .mts scanned, symlink and retired bridge flagged, missing root flagged", () => {
    const root = mkdtempSync(join(process.cwd(), ".tmp-education-boundary-"));
    try {
      const write = (relative: string, content: string) => {
        mkdirSync(join(root, dirname(relative)), { recursive: true });
        writeFileSync(join(root, relative), content);
      };
      write(
        "src/modules/business/education/services/clean.ts",
        'import { x } from "@/core/education"; export { x };',
      );
      expect(collectViolations(root)).toEqual([]);

      write(
        "src/modules/business/education/services/evade.mts",
        'import "@/integrations/supabase/client"; export const x = 1;',
      );
      write(
        "src/modules/business/education/services/education.queries.ts",
        "export const legacy = 1;",
      );
      symlinkSync(
        join(root, "src/modules/business/education/services/clean.ts"),
        join(root, "src/modules/business/education/services/link.ts"),
      );
      const violations = collectViolations(root);
      expect(violations.some((v) => v.includes("evade.mts"))).toBe(true);
      expect(
        violations.some((v) =>
          v.includes("retired compatibility bridge must not be recreated"),
        ),
      ).toBe(true);
      expect(violations.some((v) => v.includes("symlink"))).toBe(true);
    } finally {
      rmSync(root, { recursive: true, force: true });
    }

    const empty = mkdtempSync(join(process.cwd(), ".tmp-education-boundary-"));
    try {
      expect(collectViolations(empty)).not.toEqual([]);
    } finally {
      rmSync(empty, { recursive: true, force: true });
    }
  });
});
