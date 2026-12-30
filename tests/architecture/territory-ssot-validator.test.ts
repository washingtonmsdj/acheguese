import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import {
  collectViolations,
  findRetiredImports,
  findTableChains,
  findTableWrites,
  hasCodeToken,
  isRuntimeCodeFile,
} from "../../tools/architecture/validate-territory-ssot";

/**
 * Onda 322B: o gate de território SSOT só via a grafia exata — inclusive
 * `.from('territorial_group_members' as never)` real em
 * LocationGeocodingService, fora do owner. Cada evasão abaixo precisa ser
 * detectada; controles não podem gerar falso positivo.
 */

const tablesOf = (source: string) => findTableChains(source).map((chain) => chain.table);

describe("acesso a tabela de grupos fora do owner", () => {
  const evasions: [string, string][] = [
    ["grafia exata", `await supabase.from("territorial_groups").select("id");`],
    ["as never (caso real)", `await supabase.from('territorial_group_members' as never).select("location_id");`],
    ["template", "await supabase.from(`territorial_groups`).select();"],
    ["concatenado", `await supabase.from("territorial_" + "groups").select();`],
    ["bracket from", `await supabase["from"]("territorial_groups").select();`],
    ["optional chain", `await supabase?.from?.("territorial_groups")?.select();`],
    ["variável literal", `const t = "territorial_groups"; await supabase.from(t).select();`],
    ["variável as const", `const t = "territorial_groups" as const; await supabase.from(t).select();`],
    ["genérico aninhado", `await supabase.from<Record<string, unknown>>("territorial_groups").select();`],
    ["comentário no meio", `await supabase.from(/*x*/"territorial_groups").select();`],
    ["satisfies", `await supabase.from("territorial_groups" satisfies string).select();`],
    ["schema antes", `await supabase.schema("public").from("territorial_groups").select();`],
  ];
  it.each(evasions)("detecta: %s", (_name, source) => {
    expect(tablesOf(source).some((table) => table.startsWith("territorial_group"))).toBe(true);
  });

  const controls: [string, string][] = [
    ["outra tabela", `await supabase.from("locations").select("id");`],
    ["menção em comentário", `// supabase.from("territorial_groups")\nexport const x = 1;`],
    ["menção em string", `export const doc = "from('territorial_groups')";`],
    ["Array.from", `export const chars = Array.from("territorial_groups");`],
    ["variável dinâmica", `await supabase.from(tableName).select();`],
  ];
  it.each(controls)("não reprova controle: %s", (_name, source) => {
    expect(tablesOf(source).some((table) => table.startsWith("territorial_group"))).toBe(false);
  });
});

describe("mutação de locations fora dos writers autorizados", () => {
  const evasions: [string, string][] = [
    ["grafia exata", `await supabase.from("locations").insert({});`],
    ["bracket mutação", `await supabase.from("locations")["delete"]();`],
    ["optional chain", `await supabase?.from?.("locations")?.update({});`],
    ["statement separado", `const q = supabase.from("locations"); await q.upsert({});`],
    ["as never", `await supabase.from('locations' as never).update({});`],
    ["concatenado", `await supabase.from("loca" + "tions").insert({});`],
    ["mutação após select", `await supabase.from("locations").select("*").insert({});`],
  ];
  it.each(evasions)("detecta mutação: %s", (_name, source) => {
    expect(findTableWrites(source, "locations").length).toBeGreaterThan(0);
  });

  const controls: [string, string][] = [
    ["leitura", `await supabase.from("locations").select("*").eq("id", id);`],
    ["outra tabela mutada", `await supabase.from("profiles").insert({});`],
    ["menção em comentário", `// supabase.from("locations").insert({})\nexport const x = 1;`],
    ["builder de leitura em variável", `const q = supabase.from("locations"); await q.select("*");`],
  ];
  it.each(controls)("não reprova controle: %s", (_name, source) => {
    expect(findTableWrites(source, "locations")).toEqual([]);
  });
});

describe("imports aposentados de core/location", () => {
  const file = "src/core/location/services/Consumer.ts";
  const evasions: [string, string][] = [
    ["alias exato", `import { x } from "@/core/location/services/TerritorialGroupsReadService";`],
    ["relativo", `import { x } from "./TerritorialGroupsReadService";`],
    ["relativo com extensão", `import { x } from "../repositories/createTerritorialGroupRepository.ts";`],
    ["re-export", `export { x } from "@/core/location/repositories/createTerritorialGroupRepository";`],
    ["dynamic concatenado", `const m = await import("@/core/location/services/" + "TerritorialGroupsReadService");`],
    ["require variável", `const p = "@/core/location/services/TerritorialGroupsReadService"; const m = require(p);`],
    ["backslash", String.raw`import { x } from "@/core\\location\\services\\TerritorialGroupsReadService";`],
    ["query", `import { x } from "@/core/location/services/TerritorialGroupsReadService?raw";`],
  ];
  it.each(evasions)("detecta: %s", (_name, source) => {
    expect(findRetiredImports(file, source).length).toBeGreaterThan(0);
  });

  const controls: [string, string][] = [
    ["owner territorial", `import { x } from "@/core/territorial/repositories/createTerritorialGroupRepository";`],
    ["menção em comentário", `// nunca importe "@/core/location/services/TerritorialGroupsReadService"\nexport const x = 1;`],
    ["menção em string", `export const doc = "@/core/location/services/TerritorialGroupsReadService";`],
  ];
  it.each(controls)("não reprova controle: %s", (_name, source) => {
    expect(findRetiredImports(file, source)).toEqual([]);
  });
});

describe("extensões e tokens de contrato", () => {
  it("escaneia extensões de código completas, não testes", () => {
    for (const ext of ["ts", "tsx", "mts", "cts", "js", "jsx", "mjs", "cjs"]) {
      expect(isRuntimeCodeFile(`src/x.${ext}`)).toBe(true);
    }
    expect(isRuntimeCodeFile("src/x.spec.ts")).toBe(false);
    expect(isRuntimeCodeFile("src/__tests__/x.ts")).toBe(false);
  });

  it("token em comentário/string não satisfaz contrato", () => {
    expect(hasCodeToken(`// [canonicalFlag]: value\nexport const x = 1;`, "canonicalFlag")).toBe(false);
    expect(hasCodeToken(`export const s = "canonicalFlag";`, "canonicalFlag")).toBe(false);
    expect(hasCodeToken(`export const o = { [canonicalFlag]: value };`, "canonicalFlag")).toBe(true);
  });
});

/* ------------------------------------------------------------------ */

const roots: string[] = [];
afterEach(() => {
  for (const root of roots.splice(0)) fs.rmSync(root, { recursive: true, force: true });
});

function writeTree(files: Record<string, string>): string {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "territory-ssot-"));
  roots.push(root);
  for (const [relative, content] of Object.entries(files)) {
    const full = path.join(root, relative);
    fs.mkdirSync(path.dirname(full), { recursive: true });
    fs.writeFileSync(full, content);
  }
  return root;
}

function cleanTree(extra: Record<string, string> = {}): string {
  return writeTree({
    "src/core/territorial/owner.ts":
      `export const read = () => supabase.from("territorial_groups").select("id");\n`,
    "src/core/location/types/index.ts":
      `export { TERRITORIAL_GROUP_STATUS } from "@/core/territorial/contracts";\n` +
      `export type { TerritorialGroup } from "@/core/territorial/contracts";\n`,
    "src/core/location/index.ts": `export {};\n`,
    "src/core/landing/services/LandingService.ts":
      `export * from "./territorialLanding.queries";\n`,
    "src/core/landing/services/territorialLanding.queries.ts": `export {};\n`,
    "supabase/functions/territorial-get-tree/index.ts": `export {};\n`,
    "supabase/functions/territory-ai-content/index.ts": `export {};\n`,
    "supabase/functions/admin-highlights-rpc/index.ts":
      `export const read = () => supabase.from("territorial_groups").select("id");\n`,
    "supabase/functions/territorial-update-group-visibility/index.ts":
      `export const write = () => supabase.from("territorial_groups")` +
      `.update({ metadata: { [canonicalFlag]: value } });\n`,
    ...extra,
  });
}

describe("árvore fail-closed", () => {
  it("árvore limpa passa", () => {
    expect(collectViolations(cleanTree())).toEqual([]);
  });

  it("evasão real em .mts fora do owner reprova", () => {
    const root = cleanTree({
      "src/core/location/services/evil.mts":
        `export const read = () => supabase.from('territorial_group_members' as never).select("location_id");\n`,
    });
    expect(collectViolations(root).join("\n")).toContain("evil.mts");
  });

  it("artefato aposentado recriado como .mts reprova", () => {
    const root = cleanTree({
      "src/core/location/services/TerritorialGroupsReadService.mts": `export {};\n`,
    });
    expect(collectViolations(root).join("\n")).toContain("recreated");
  });

  it("highlights com projeção larga reprova", () => {
    const root = cleanTree({
      "supabase/functions/admin-highlights-rpc/index.ts":
        `export const read = () => supabase.from("territorial_groups").select("*");\n`,
    });
    expect(collectViolations(root).join("\n")).toContain("id projection");
  });

  it("group visibility com delete via bracket reprova", () => {
    const root = cleanTree({
      "supabase/functions/territorial-update-group-visibility/index.ts":
        `export const write = () => supabase.from("territorial_groups")["delete"]();\n` +
        `export const meta = { [canonicalFlag]: value };\n`,
    });
    expect(collectViolations(root).join("\n")).toContain("update-only");
  });

  it("declaração local + re-export só em comentário reprova", () => {
    const root = cleanTree({
      "src/core/location/types/index.ts":
        `// export type { TerritorialGroup } from "@/core/territorial/contracts"\n` +
        `export type TerritorialGroup = { id: string };\n`,
    });
    const violations = collectViolations(root).join("\n");
    expect(violations).toContain("must not be declared");
    expect(violations).toContain("re-export");
  });

  it("landing só em comentário reprova", () => {
    const root = cleanTree({
      "src/core/landing/services/LandingService.ts":
        `// from "./territorialLanding.queries"\nexport {};\n`,
    });
    expect(collectViolations(root).join("\n")).toContain("territorialLanding.queries");
  });

  it("raiz ausente reprova nomeado, sem verde falso", () => {
    const root = writeTree({});
    const violations = collectViolations(root).join("\n");
    expect(violations).toContain("src: runtime root is missing");
    expect(violations).toContain("supabase/functions: runtime root is missing");
  });

  it("symlink de pasta e symlink quebrado de código reprovam", () => {
    const root = cleanTree();
    const outside = writeTree({ "hidden.ts": `export {};\n` });
    fs.symlinkSync(outside, path.join(root, "src/linked"), "dir");
    fs.symlinkSync(
      path.join(root, "src/nao-existe.ts"),
      path.join(root, "src/broken.ts"),
    );
    const violations = collectViolations(root).join("\n");
    expect(violations).toContain("symlinked directory");
    expect(violations).toContain("broken symlink");
  });
});
