import {
  mkdirSync,
  mkdtempSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { dirname, join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import type { DomainRegistryEntry } from "../../tools/architecture/architecture-registry";
import {
  analyzeSourceFile,
  collectViolations,
} from "../../tools/architecture/validate-architecture-governance";

const PAGE = "src/app/pages/Evil.tsx";
const SERVICE = "src/core/x/services/FooService.ts";
const MODULE_PAGE = "src/modules/alpha/pages/X.tsx";

function kinds(file: string, content: string): string[] {
  return analyzeSourceFile(file, content).map((v) => v.kind);
}

describe("architecture governance validator (fail-closed)", () => {
  it("detecta acesso direto ao Supabase em qualquer grafia", () => {
    const evasions = [
      'import { supabase as sb } from "../../integrations/supabase/client";\nexport const a = () => sb.from("profiles");',
      'const sb = supabase;\nexport const a = () => sb["from"]("profiles");',
      'export const a = () => supabase?.rpc?.("x");',
      'export const a = () => supabase /*c*/ . from /*c*/ ("profiles");',
      'import "@/integrations";\nexport const a = 1;',
      'const m = "@/integrations/supabase/client";\nexport const load = () => import(m);',
      'import { createClient } from "@supabase/supabase-js";\nexport const a = createClient;',
      'const t = "/*";\nexport const a = () => supabase.from("profiles");\nconst u = "*/";',
      'export const a = () => (supabase as any).from("profiles");',
      'import * as ns from "@/integrations/supabase";\nexport const a = () => ns.supabase.from("profiles");',
      'const { supabase: sb } = await import("@/integrations/supabase");\nexport const a = () => sb.from("profiles");',
    ];
    for (const content of evasions) {
      expect(kinds(PAGE, content), content).toContain("db-boundary");
    }
  });

  it("detecta notifications/family em qualquer grafia", () => {
    const evasions = [
      "export const a = (db) => db.from(`notifications`);",
      'export const a = (db) => db.from("notifi" + "cations");',
      'export const a = (db) => db["from"]("public.notifications");',
      'const t = "notifications";\nexport const a = (db) => db.from(t);',
      "export const a = (db) => db.from('notifications' as never);",
      "export const a = (db) => db.rpc(`create_notification`);",
      "export const a = (db) => db.from(FAMILY_TABLES.connections);",
      "export const a = (db) => db?.from?.('family_connections');",
    ];
    for (const content of evasions) {
      expect(kinds(SERVICE, content), content).toContain("db-boundary");
    }
  });

  it("detecta import cruzado entre modulos em qualquer grafia", () => {
    const evasions = [
      'import "../../beta/evil";',
      'export const r = () => require("@/modules/beta/evil");',
      "export const t = () => import(`@/modules/beta/evil`);",
      'const m = "@/modules/beta/evil";\nexport const load = () => import(m);',
      'export { x } from "@/modules";',
      'import { x } from "@/modules\\\\beta\\\\evil";',
      'import { x } from "@/modules/beta/evil?query=1";',
      'import { x } from "../../beta/evil.mts";',
    ];
    for (const content of evasions) {
      expect(kinds(MODULE_PAGE, content), content).toContain(
        "cross-module-import",
      );
    }
  });

  it("detecta regra de negocio em if quebrado em linhas", () => {
    const content =
      "export function useX(profile) {\n  if (\n    profile &&\n    profile.status === 'active'\n  ) return 1;\n  return 0;\n}";
    expect(kinds("src/modules/alpha/hooks/useX.ts", content)).toContain(
      "business-logic-in-ui",
    );
  });

  it("nao flagra legitimos", () => {
    expect(kinds(PAGE, "export const a = Array.from([1, 2]);")).toEqual([]);
    expect(
      kinds(PAGE, '// supabase.from("notifications")\nexport const a = 1;'),
    ).toEqual([]);
    expect(
      kinds(PAGE, 'export const s = "supabase.from(\'notifications\')";'),
    ).toEqual([]);
    expect(
      kinds(
        "src/core/notifications/utils/__tests__/x.spec.ts",
        'vi.mock("@/integrations/supabase", () => ({ supabase: {} }));',
      ),
    ).toEqual([]);
    expect(
      kinds(MODULE_PAGE, 'import { x } from "@/modules/alpha/lib/x";'),
    ).toEqual([]);
    expect(kinds(MODULE_PAGE, 'import { x } from "../components/Y";')).toEqual(
      [],
    );
    expect(
      kinds(
        "src/core/notifications/services/NotificationService.ts",
        'export const a = (db) => db.from("notifications");',
      ),
    ).toEqual([]);
    expect(
      kinds(
        PAGE,
        'import { ProfileService } from "@/core/profiles/services/ProfileService";\nexport const a = ProfileService;',
      ),
    ).toEqual([]);
  });
});

describe("collectViolations (arvore + registry)", () => {
  const roots: string[] = [];

  afterEach(() => {
    for (const root of roots.splice(0)) {
      rmSync(root, { recursive: true, force: true });
    }
  });

  function fixture(files: Record<string, string>): string {
    const root = mkdtempSync(join(process.cwd(), ".tmp-gov328-"));
    roots.push(root);
    for (const [relative, content] of Object.entries(files)) {
      const full = join(root, relative);
      mkdirSync(dirname(full), { recursive: true });
      writeFileSync(full, content);
    }
    return root;
  }

  function entry(partial: Partial<DomainRegistryEntry>): DomainRegistryEntry {
    return {
      id: "profile",
      label: "test",
      sourceRoots: ["src/core/foo"],
      docsPaths: [],
      ssotPaths: [],
      routePrefixes: [],
      adminRoutePrefixes: [],
      criticality: "low",
      canonicalServiceBasenames: [],
      canonicalTypeBasenames: [],
      adminSummary: "",
      docsSummary: "",
      ssotSummary: "",
      ...partial,
    } as DomainRegistryEntry;
  }

  it("src ausente e violacao, nao verde", () => {
    const root = fixture({});
    const violations = collectViolations(root, []);
    expect(violations.map((v) => v.kind)).toContain("scan-integrity");
  });

  it("escaneia .mts, symlink e ssotPath morto", () => {
    const root = fixture({
      "src/core/foo/index.ts": "export const a = 1;",
      "src/modules/alpha/pages/Evil.mts":
        'import { x } from "@/modules/beta/evil";\nexport const y = x;',
    });
    symlinkSync(
      join(root, "src/core/foo"),
      join(root, "src/modules/alpha/linkdir"),
    );
    const violations = collectViolations(root, [
      entry({ ssotPaths: ["src/core/foo/MissingService.ts"] }),
    ]);
    const summary = violations.map((v) => `${v.kind}:${v.file}`);
    expect(summary).toContain(
      "cross-module-import:src/modules/alpha/pages/Evil.mts",
    );
    expect(summary).toContain("scan-integrity:src/modules/alpha/linkdir");
    expect(summary).toContain("scan-integrity:src/core/foo/MissingService.ts");
  });

  it("duplicate-type respeita fronteira de diretorio do container", () => {
    const root = fixture({
      "src/core/foo/Thing.types.ts": "export type Thing = 1;",
      "src/core/foobar/Thing.types.ts": "export type Thing = 2;",
    });
    const violations = collectViolations(root, [
      entry({ canonicalTypeBasenames: ["Thing.types.ts"] }),
    ]);
    const duplicates = violations.filter((v) => v.kind === "duplicate-type");
    expect(duplicates.map((v) => v.file)).toEqual([
      "src/core/foobar/Thing.types.ts",
    ]);
  });

  it("parallel-service lowercase e hint sem facade nao escapam", () => {
    const root = fixture({
      "src/core/foo/services/WidgetService.ts":
        "export class WidgetService {}",
      "src/core/other/widgetservice.ts":
        "// compatibility facade\nexport class WidgetService { run() { return 1; } }",
      "src/core/legacy/WidgetService.ts":
        'export * from "../foo/services/WidgetService";',
    });
    const violations = collectViolations(root, [
      entry({
        ssotPaths: ["src/core/foo/services/WidgetService.ts"],
        canonicalServiceBasenames: ["WidgetService.ts"],
      }),
    ]);
    const parallel = violations.filter((v) => v.kind === "parallel-service");
    expect(parallel.map((v) => v.file)).toEqual([
      "src/core/other/widgetservice.ts",
    ]);
  });
});
