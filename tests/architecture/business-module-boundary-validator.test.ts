import { mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { describe, expect, it } from "vitest";

import {
  analyzeAnalyticsService,
  analyzeCreateHook,
  analyzeIntegrationAccess,
  analyzeRetiredAnalytics,
  collectViolations,
  mutatesBusinessData,
} from "../../tools/architecture/validate-business-module-boundaries";

const MODULE_FILE = "src/modules/business/feature/service.ts";

describe("business module boundary validator (fail-closed)", () => {
  it("catches every integration/supabase-js spelling that used to pass", () => {
    const evasions = [
      'import { supabase } from "../../../integrations/supabase/client";',
      'import "@/integrations/supabase/client";',
      'export { x } from "@/integrations/supabase/client";',
      'const m = require("@supabase/supabase-js");',
      'const p = "@/integrations/supabase/client"; export const load = () => import(p);',
      "export const load = () => import(`@/integrations/supabase/client`);",
      'export const load = () => import("@/integrations/" + "supabase/client");',
      'import { createClient } from "@supabase/supabase-js/dist/index";',
      'import { supabase } from "@/integrations\\\\supabase\\\\client";',
      'import { supabase } from "@/integrations/supabase/client.ts?x=1";',
      'const CFG = { path: "@/integrations/supabase/client" }; export const load = () => import(CFG.path);',
      'import { type Json, supabase } from "@/integrations/supabase";',
    ];
    for (const source of evasions) {
      expect(analyzeIntegrationAccess(MODULE_FILE, source), source).not.toEqual([]);
    }
  });

  it("keeps type-only imports, mocks and comments/strings legitimate", () => {
    const legitimate = [
      'import type { Json } from "@/integrations/supabase";',
      'import { type Json } from "@/integrations/supabase";',
      'export type { Json } from "@/integrations/supabase";',
      'vi.mock("@/integrations/supabase", () => ({}));',
      '// import { supabase } from "@/integrations/supabase/client";',
      'export const hint = "from \\"@/integrations/supabase\\"";',
      'import { BusinessService } from "@/core/business/services/BusinessService";',
      'import { helper } from "../../shared/helper";',
    ];
    for (const source of legitimate) {
      expect(analyzeIntegrationAccess(MODULE_FILE, source), source).toEqual([]);
    }
  });

  it("catches business_data mutations in every spelling", () => {
    const evasions = [
      'await supabase.from("business_data").insert({});',
      "await supabase.from(`business_data`).insert({});",
      'await supabase.from("business_" + "data").update({});',
      'const TABLE = "business_data"; await supabase.from(TABLE).upsert({});',
      'await supabase["from"]("business_data").delete();',
      'await supabase?.from?.("business_data")?.insert({});',
      'const q = supabase.from("business_data"); await q.insert({});',
      'const q = supabase.from("business_data").select("*"); const r = q; await r.delete();',
      'await supabase.from("business_data").select("a;b").insert({});',
      'await supabase.from("public.business_data").insert({});',
      'const q = supabase.from("business_data"); const { insert } = q; await insert({});',
      'await supabase.from("business_data") /* c */ . /* c */ update({});',
    ];
    for (const source of evasions) {
      expect(mutatesBusinessData(source), source).toBe(true);
    }
  });

  it("keeps business_data reads and other-table writes legitimate", () => {
    const legitimate = [
      'await supabase.from("business_data").select("*").eq("id", id);',
      'await supabase.from("profiles").insert({});',
      'const q = supabase.from("business_data"); await q.select("*");',
      '// supabase.from("business_data").insert({})',
      'export const doc = ".from(\\"business_data\\").insert({})";',
    ];
    for (const source of legitimate) {
      expect(mutatesBusinessData(source), source).toBe(false);
    }
  });

  it("catches retired analytics markers in any string spelling", () => {
    const evasions = [
      'await supabase.from("business_views").select("*");',
      "await supabase.rpc(`get_business_views_summary`);",
      'await supabase.rpc("get_business_views_" + "last_7_days");',
      'const VIEW = "business_views"; await supabase.from(VIEW).select("*");',
    ];
    for (const source of evasions) {
      expect(analyzeRetiredAnalytics("src/core/business/x.ts", source), source).not.toEqual([]);
    }
    expect(
      analyzeRetiredAnalytics("src/core/business/x.ts", '// business_views retired\nexport const label = "business views";'),
    ).toEqual([]);
  });

  it("delegation must be real code, not a comment or string", () => {
    expect(analyzeAnalyticsService("// AnalyticsService.getMetrics(\nexport const x = 1;")).not.toEqual([]);
    expect(analyzeAnalyticsService('export const hint = "AnalyticsService.getMetrics(";\n')).not.toEqual([]);
    expect(
      analyzeAnalyticsService(
        'import { AnalyticsService as AS } from "@/core/analytics/AnalyticsService";\nexport const f = () => AS.getMetrics("business", id);',
      ),
    ).toEqual([]);
    expect(
      analyzeAnalyticsService(
        'import { AnalyticsService } from "@/core/analytics/AnalyticsService";\nimport { supabase } from "../../../integrations/supabase/client";\nexport const f = () => AnalyticsService.getMetrics("business", id);',
      ),
    ).not.toEqual([]);

    expect(analyzeCreateHook("// BusinessService.createBusiness(\nexport const x = 1;")).not.toEqual([]);
    expect(
      analyzeCreateHook(
        'import { BusinessService } from "@/core/business/services/BusinessService";\nexport const f = () => BusinessService.createBusiness(input);',
      ),
    ).toEqual([]);
    expect(
      analyzeCreateHook(
        'import { BusinessService } from "@/core/business/services/BusinessService";\nimport { MPS } from "@/core/profiles/MultiProfileService";\nexport const f = () => BusinessService.createBusiness(input);',
      ),
    ).not.toEqual([]);
    expect(
      analyzeCreateHook(
        'import { BusinessService } from "@/core/business/services/BusinessService";\nexport const f = async () => { await svc["createProfile"]({}); return BusinessService.createBusiness(input); };',
      ),
    ).not.toEqual([]);
  });

  it("collectViolations is fail-closed on symlinks, .mts and missing roots", () => {
    const root = mkdtempSync(join(process.cwd(), ".tmp-business-boundary-"));
    try {
      const write = (relative: string, content: string) => {
        mkdirSync(join(root, dirname(relative)), { recursive: true });
        writeFileSync(join(root, relative), content);
      };
      write(
        "src/modules/business/hooks/useBusinessCreateMultiProfile.ts",
        'import { BusinessService } from "@/core/business/services/BusinessService";\nexport const f = () => BusinessService.createBusiness(input);\n',
      );
      write(
        "src/core/business/services/business-analytics.service.ts",
        'import { AnalyticsService } from "@/core/analytics/AnalyticsService";\nexport const f = () => AnalyticsService.getMetrics("business", id);\n',
      );
      expect(collectViolations(root)).toEqual([]);

      write("src/modules/business/evil.mts", 'import { supabase } from "@/integrations/supabase/client";\n');
      expect(collectViolations(root).join("\n")).toContain("evil.mts");
      rmSync(join(root, "src/modules/business/evil.mts"));

      symlinkSync(join(root, "src/core/business"), join(root, "src/modules/business/linked"));
      expect(collectViolations(root).join("\n")).toContain("symlink");
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
    expect(collectViolations(join(process.cwd(), ".tmp-business-boundary-missing-root"))).not.toEqual([]);
  });
});
