import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import {
  collectViolations,
  containsRetiredTable,
  extractModuleSpecifiers,
  resolveSpecifier,
} from "../../tools/architecture/validate-gastronomy-module-boundaries";

/**
 * Onda 323B: o gate de fronteiras da Gastronomia só via a grafia exata
 * `from "@/integrations/..."`. 14 de 18 evasões passavam limpas no CLI
 * original (relativo, side-effect, require, template, sem-espaço,
 * comentário, backslash, barrel, subpath do Supabase, variável literal,
 * swallow via comentário `import type`, `.mts`, legado relativo, tabela
 * concatenada, caller fora do módulo, bridge aposentado como symlink
 * quebrado). Cada uma precisa ser detectada; controles não podem gerar
 * falso positivo.
 */

const GASTRO = "src/modules/business/gastronomy";
let roots: string[] = [];

function fixture(files: Record<string, string>): string {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "gastro-boundary-"));
  roots.push(root);
  const write = (relative: string, content: string) => {
    const absolute = path.join(root, relative);
    fs.mkdirSync(path.dirname(absolute), { recursive: true });
    fs.writeFileSync(absolute, content);
  };
  write(
    "docs/architecture/SSOT_REGISTRY.md",
    "gastronomy_profiles\nsrc/core/business/services/GastronomyProfileService.ts\n",
  );
  write(`${GASTRO}/types/gastronomy/index.ts`, 'export * from "@/core/business/types/gastronomy";\n');
  write(`${GASTRO}/types/menu.ts`, 'export * from "@/core/business/types/gastronomyMenu";\n');
  write(`${GASTRO}/niches/pizzaria/types.ts`, 'export * from "@/core/business/niches/pizzaria/types";\n');
  for (const [relative, content] of Object.entries(files)) write(relative, content);
  return root;
}

afterEach(() => {
  for (const root of roots) fs.rmSync(root, { recursive: true, force: true });
  roots = [];
});

describe("acesso runtime direto a integrations dentro da Gastronomia", () => {
  const evasions: [string, string][] = [
    ["grafia exata", 'import { s } from "@/integrations/supabase/client";'],
    ["relativo resolvido", 'import { s } from "../../../integrations/supabase/client";'],
    ["side-effect", 'import "@/integrations/supabase/client";'],
    ["require", 'const s = require("@/integrations/supabase/client");'],
    ["template dinâmico", "const m = await import(`@/integrations/supabase/client`);"],
    ["sem espaço", 'import{s}from"@/integrations/supabase/client";'],
    ["comentário no meio", 'import { s } from /*x*/ "@/integrations/supabase/client";'],
    ["backslash", 'import { s } from "@\\integrations\\supabase\\client";'],
    ["query suffix", 'import { s } from "@/integrations/supabase/client?raw";'],
    ["barrel", 'import { s } from "@/integrations";'],
    ["variável literal", 'const p = "@/integrations/supabase/client"; const m = await import(p);'],
    ["concatenado", 'const m = await import("@/integrations/" + "supabase/client");'],
    ["swallow via comentário import type", '/* import type */\nimport { s } from "@/integrations/supabase/client";'],
    ["re-export", 'export { s } from "@/integrations/supabase/client";'],
  ];

  it.each(evasions)("detecta: %s", (_name, source) => {
    const root = fixture({ [`${GASTRO}/evil.ts`]: `${source}\n` });
    const violations = collectViolations(root);
    expect(violations.some((v) => v.includes("evil.ts"))).toBe(true);
  });

  it("detecta arquivo .mts e subpath do pacote Supabase", () => {
    const root = fixture({
      [`${GASTRO}/evil.mts`]: 'import { s } from "@/integrations/supabase/client";\n',
      [`${GASTRO}/sub.ts`]: 'import { c } from "@supabase/supabase-js/dist/main/index.js";\n',
    });
    const violations = collectViolations(root);
    expect(violations.some((v) => v.includes("evil.mts"))).toBe(true);
    expect(violations.some((v) => v.includes("sub.ts"))).toBe(true);
  });

  it("controles: type-only, core e pacote comum passam", () => {
    const root = fixture({
      [`${GASTRO}/ok.ts`]: [
        'import type { Json } from "@/integrations/supabase";',
        'import { type RealtimePostgresChangesPayload } from "@/integrations/supabase";',
        'import { menu } from "@/core/business/services/menu.queries";',
        "const lazy = () => import('qrcode.react');",
        "// import { s } from \"@/integrations/supabase/client\"; (comentário)",
        "export const label = 'integrations';",
      ].join("\n") + "\n",
    });
    expect(collectViolations(root)).toEqual([]);
  });
});

describe("imports legados de compatibilidade e tabela aposentada", () => {
  it("detecta legado relativo, com extensão e caller fora do módulo", () => {
    const root = fixture({
      [`${GASTRO}/legacy-rel.ts`]: 'import { x } from "./services/MenuService";\n',
      [`${GASTRO}/legacy-ext.ts`]: 'import { x } from "@/modules/business/gastronomy/services/MenuService.ts";\n',
      "src/app/outside.ts": 'import { x } from "@/modules/business/gastronomy/services/MenuService";\n',
    });
    const violations = collectViolations(root);
    for (const file of ["legacy-rel.ts", "legacy-ext.ts", "outside.ts"]) {
      expect(violations.some((v) => v.includes(file)), file).toBe(true);
    }
  });

  it("detecta tabela aposentada concatenada; comentário não é violação", () => {
    expect(containsRetiredTable('const t = "gastronomy_" + "establishments";')).toBe(true);
    expect(containsRetiredTable("// gastronomy_establishments era a tabela antiga\n")).toBe(false);
    const root = fixture({
      [`${GASTRO}/table.ts`]: 'const t = "gastronomy_" + "establishments";\n',
    });
    expect(collectViolations(root).some((v) => v.includes("table.ts"))).toBe(true);
  });

  it("bridge aposentado recriado como symlink quebrado é violação", () => {
    const root = fixture({});
    const link = path.join(root, GASTRO, "services/MenuService.ts");
    fs.mkdirSync(path.dirname(link), { recursive: true });
    fs.symlinkSync("/nonexistent-target", link);
    expect(
      collectViolations(root).some((v) => v.includes("retired compatibility bridge")),
    ).toBe(true);
  });

  it("superfície contratual só com menção em comentário não passa", () => {
    const root = fixture({
      [`${GASTRO}/types/menu.ts`]: '// reuse @/core/business/types/gastronomyMenu\nexport interface CartItem {}\n',
    });
    expect(collectViolations(root).some((v) => v.includes("types/menu.ts"))).toBe(true);
  });
});

describe("extração e resolução de specifiers", () => {
  it("resolve alias, relativo, extensão e index; pacote bare é null", () => {
    expect(resolveSpecifier("@/integrations/supabase", `${GASTRO}/a.ts`)).toBe("src/integrations/supabase");
    expect(resolveSpecifier("../../../integrations", `${GASTRO}/a.ts`)).toBe("src/integrations");
    expect(resolveSpecifier("./services/MenuService.ts", `${GASTRO}/a.ts`)).toBe(`${GASTRO}/services/MenuService`);
    expect(resolveSpecifier("react", `${GASTRO}/a.ts`)).toBeNull();
  });

  it("marca type-only sem engolir o import runtime seguinte", () => {
    const specs = extractModuleSpecifiers(
      'import type { Json } from "@/integrations/supabase";\nimport { s } from "@/integrations/supabase/client";',
    );
    expect(specs).toContainEqual({ specifier: "@/integrations/supabase", typeOnly: true });
    expect(specs).toContainEqual({ specifier: "@/integrations/supabase/client", typeOnly: false });
  });
});
