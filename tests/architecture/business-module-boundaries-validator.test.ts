import fs from "node:fs";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import {
  collectViolations,
  findDirectInfrastructureAccess,
  findRetiredAnalyticsMarkers,
  hasCodeToken,
  isRuntimeCodeFile,
  mutatesBusinessData,
} from "../../tools/architecture/validate-business-module-boundaries";

/**
 * Onda 321B: o gate de fronteiras do Business só via a grafia exata
 * (18/20 evasões escapavam). Cada caso abaixo é uma grafia equivalente
 * que precisa ser detectada, mais controles positivos sem falso positivo.
 */

const BUSINESS_FILE = "src/modules/business/hooks/useThing.ts";

describe("acesso direto à infra no módulo Business", () => {
  const evasions: [string, string][] = [
    ["alias exato", `import { supabase } from "@/integrations/supabase";`],
    ["relativo resolvido", `import { supabase } from "../../../integrations/supabase";`],
    ["side-effect", `import "@/integrations/supabase";`],
    ["require", `const { supabase } = require("@/integrations/supabase");`],
    ["dynamic template", "const m = await import(`@/integrations/supabase`);"],
    ["dynamic concatenado", `const m = await import("@/integrations/" + "supabase");`],
    ["comentário entre from e specifier", `import { supabase } from/*x*/"@/integrations/supabase";`],
    ["backslash", String.raw`import { supabase } from "@/integrations\\supabase";`],
    ["query no specifier", `import { supabase } from "@/integrations/supabase?raw";`],
    ["re-export", `export { supabase } from "@/integrations/supabase";`],
    ["variável literal", `const p = "@/integrations/supabase"; const m = await import(p);`],
    ["barrel integrations", `import { supabase } from "@/integrations";`],
  ];
  it.each(evasions)("detecta integrations: %s", (_name, source) => {
    expect(findDirectInfrastructureAccess(BUSINESS_FILE, source)).toContain("integrations");
  });

  const supabaseEvasions: [string, string][] = [
    ["pacote exato", `import { createClient } from "@supabase/supabase-js";`],
    ["subpath", `import { createClient } from "@supabase/supabase-js/dist/main/index.js";`],
    ["require", `const { createClient } = require("@supabase/supabase-js");`],
    ["template", "const m = await import(`@supabase/supabase-js`);"],
    ["concatenado", `const m = await import("@supabase/" + "supabase-js");`],
  ];
  it.each(supabaseEvasions)("detecta pacote Supabase: %s", (_name, source) => {
    expect(findDirectInfrastructureAccess(BUSINESS_FILE, source)).toContain("supabase-package");
  });

  const controls: [string, string][] = [
    ["import type", `import type { Json } from "@/integrations/supabase";`],
    ["inline type-only", `import { type Json } from "@/integrations/supabase";`],
    ["export type", `export type { Json } from "@/integrations/supabase";`],
    ["type import()", `type Client = import("@/integrations/supabase").Client;`],
    ["core business", `import { BusinessService } from "@/core/business";`],
    ["relativo fora de integrations", `import { x } from "../../core/business/services/BusinessService";`],
    ["menção em comentário", `// nunca importe "@/integrations/supabase" aqui\nexport const x = 1;`],
    ["menção em string", `export const doc = "from '@/integrations/supabase'";`],
    ["pacote vizinho", `import { x } from "@supabase/auth-js";`],
  ];
  it.each(controls)("não reprova controle: %s", (_name, source) => {
    expect(findDirectInfrastructureAccess(BUSINESS_FILE, source)).toEqual([]);
  });

  it("import misto type+runtime continua runtime", () => {
    const source = `import { type Json, supabase } from "@/integrations/supabase";`;
    expect(findDirectInfrastructureAccess(BUSINESS_FILE, source)).toContain("integrations");
  });
});

describe("mutação de business_data fora do owner", () => {
  const evasions: [string, string][] = [
    ["grafia exata", `await supabase.from("business_data").insert({});`],
    ["template", "await supabase.from(`business_data`).update({});"],
    ["concatenado", `await supabase.from("business_" + "data").upsert({});`],
    ["bracket from", `await supabase["from"]("business_data").delete();`],
    ["bracket mutação", `await supabase.from("business_data")["insert"]({});`],
    ["optional chain", `await supabase?.from?.("business_data")?.insert({});`],
    ["variável literal", `const t = "business_data"; await supabase.from(t).insert({});`],
    ["genérico aninhado", `await supabase.from<Record<string, unknown>>("business_data").insert({});`],
    ["as const", `await supabase.from("business_data" as const).insert({});`],
    ["statement separado", `const q = supabase.from("business_data"); await q.insert({});`],
    ["schema antes", `await supabase.schema("public").from("business_data").insert({});`],
    ["mutação após select encadeado", `await supabase.from("business_data").select("*").insert({});`],
  ];
  it.each(evasions)("detecta mutação: %s", (_name, source) => {
    expect(mutatesBusinessData(source)).toBe(true);
  });

  const controls: [string, string][] = [
    ["leitura", `await supabase.from("business_data").select("*").eq("id", id);`],
    ["outra tabela mutada", `await supabase.from("profiles").insert({});`],
    ["menção em comentário", `// supabase.from("business_data").insert({})\nexport const x = 1;`],
    ["menção em string", `export const doc = "supabase.from('business_data').insert({})";`],
    ["insert de outro objeto no mesmo statement", `await Promise.all([supabase.from("business_data").select("*"), other.insert({})]);`],
    ["education_business_data é outra tabela", `await supabase.from("education_business_data").insert({});`],
  ];
  it.each(controls)("não reprova controle: %s", (_name, source) => {
    expect(mutatesBusinessData(source)).toBe(false);
  });
});

describe("marcadores aposentados e tokens do owner", () => {
  it("detecta marcador em template e concatenação", () => {
    expect(findRetiredAnalyticsMarkers("const t = `business_views`;")).toContain("business_views");
    expect(findRetiredAnalyticsMarkers(`rpc("get_business_views_" + "summary")`)).toContain(
      "get_business_views_summary",
    );
  });
  it("menção em comentário não é marcador nem token", () => {
    expect(findRetiredAnalyticsMarkers(`// business_views aposentado`)).toEqual([]);
    expect(hasCodeToken(`// AnalyticsService.getMetrics(`, "AnalyticsService.getMetrics(")).toBe(false);
    expect(hasCodeToken(`const s = "AnalyticsService.getMetrics(";`, "AnalyticsService.getMetrics(")).toBe(false);
    expect(hasCodeToken(`await AnalyticsService.getMetrics(id);`, "AnalyticsService.getMetrics(")).toBe(true);
  });
  it("extensões de código completas, teste fora", () => {
    for (const ext of ["ts", "tsx", "js", "jsx", "mts", "cts", "mjs", "cjs"]) {
      expect(isRuntimeCodeFile(`src/modules/business/x.${ext}`)).toBe(true);
    }
    expect(isRuntimeCodeFile("src/modules/business/x.spec.ts")).toBe(false);
    expect(isRuntimeCodeFile("src/modules/business/__tests__/x.ts")).toBe(false);
    expect(isRuntimeCodeFile("src/modules/business/README.md")).toBe(false);
  });
});

describe("árvore fail-closed", () => {
  const fixtureRoots: string[] = [];
  afterEach(() => {
    for (const root of fixtureRoots.splice(0)) {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });

  function fixture(files: Record<string, string>): string {
    const root = fs.mkdtempSync(path.join(process.cwd(), ".onda321b-fixture-"));
    fixtureRoots.push(root);
    const base: Record<string, string> = {
      "src/modules/business/hooks/useBusinessCreateMultiProfile.ts":
        `export const create = (input: unknown) => BusinessService.createBusiness(input);`,
      "src/core/business/services/business-analytics.service.ts":
        `export const get = (id: string) => AnalyticsService.getMetrics(id);`,
    };
    for (const [relative, content] of Object.entries({ ...base, ...files })) {
      const absolute = path.join(root, relative);
      fs.mkdirSync(path.dirname(absolute), { recursive: true });
      fs.writeFileSync(absolute, content);
    }
    return root;
  }

  it("árvore mínima válida passa", () => {
    expect(collectViolations(fixture({}))).toEqual([]);
  });

  it("evasão em arquivo .mts do módulo reprova", () => {
    const root = fixture({
      "src/modules/business/evil.mts": `import { supabase } from "../../integrations/supabase";`,
    });
    expect(collectViolations(root).join("\n")).toContain("evil.mts");
  });

  it("mutação fora do owner reprova; dentro do owner passa", () => {
    const outside = fixture({
      "src/core/admin/evil.ts": "await supabase.from(`business_data`).insert({});",
    });
    expect(collectViolations(outside).join("\n")).toContain("business_data");
    const inside = fixture({
      "src/core/business/services/writer.ts": `await supabase.from("business_data").insert({});`,
    });
    expect(collectViolations(inside)).toEqual([]);
  });

  it("token do owner só em comentário reprova", () => {
    const root = fixture({
      "src/core/business/services/business-analytics.service.ts":
        `// AnalyticsService.getMetrics(\nexport const get = () => null;`,
    });
    expect(collectViolations(root).join("\n")).toContain("AnalyticsService.getMetrics()");
  });

  it("bridge aposentado como symlink quebrado reprova", () => {
    const root = fixture({});
    const bridge = path.join(root, "src/modules/business/public/types/publicSnapshots.ts");
    fs.mkdirSync(path.dirname(bridge), { recursive: true });
    fs.symlinkSync(path.join(root, "nao-existe.ts"), bridge);
    expect(collectViolations(root).join("\n")).toContain("publicSnapshots.ts");
  });

  it("src ausente reprova nomeado, sem exceção", () => {
    const root = fs.mkdtempSync(path.join(process.cwd(), ".onda321b-fixture-"));
    fixtureRoots.push(root);
    const violations = collectViolations(root);
    expect(violations.length).toBeGreaterThan(0);
    expect(violations.join("\n")).toContain("missing");
  });
});
