import { spawnSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

const manifest = JSON.parse(readFileSync("tools/ci/module-certification.manifest.json", "utf8"));
const report = readFileSync("docs/07-modules/MODULE_CERTIFICATION_REPORT.md", "utf8");
const pkg = JSON.parse(readFileSync("package.json", "utf8"));

describe("gate de certificacao por modulo ativo (#50 T5)", () => {
  it("cobre exatamente os 4 modulos ativos do portal", () => {
    expect(manifest.modules.map((m: { id: string }) => m.id).sort())
      .toEqual(["business", "events", "gastronomy", "services"]);
  });

  it("toda spec declarada existe e todo modulo tem paths e specs", () => {
    for (const mod of manifest.modules) {
      expect(mod.paths.length, mod.id).toBeGreaterThan(0);
      expect(mod.specs.length, mod.id).toBeGreaterThan(0);
      for (const spec of mod.specs) expect(existsSync(spec), spec).toBe(true);
    }
  });

  it("nenhum modulo se declara certificado live sem #660", () => {
    for (const mod of manifest.modules) expect(mod.live).toMatch(/^blocked-/);
  });

  it("relatorio versionado cita cada modulo e o runner esta ligado no package.json", () => {
    for (const mod of manifest.modules) expect(report).toContain(mod.id);
    expect(pkg.scripts["test:certify:modules"]).toContain("run-module-certification.mjs");
    expect(existsSync("tools/ci/run-module-certification.mjs")).toBe(true);
  });

  // Onda 310B: o runner aprovava verde sem certificar nada quando o path
  // vinha com ./, absoluto, ou era a propria spec/gate. Entrada que o
  // gate nao entende reprova (exit 2), nunca vira "nada a certificar".
  const runCli = (args: string[]) =>
    spawnSync(process.execPath, ["tools/ci/run-module-certification.mjs", "--dry-run", ...args], {
      encoding: "utf8",
    });

  it("normaliza ./ e absoluto dentro do repo e seleciona o modulo", () => {
    for (const file of [
      "./src/modules/professionals/x.ts",
      resolve("src/modules/professionals/x.ts"),
      "src\\modules\\professionals\\x.ts",
    ]) {
      const run = runCli(["--changed", file]);
      expect(run.status, file).toBe(0);
      expect(run.stdout, file).toContain("[certify] services");
    }
  });

  it("tocar spec de certificacao ou o proprio gate seleciona o(s) modulo(s)", () => {
    const spec = runCli(["--changed", "src/app/pages/__tests__/gastronomyCart.spec.ts"]);
    expect(spec.status).toBe(0);
    expect(spec.stdout).toContain("[certify] gastronomy");
    expect(spec.stdout).not.toContain("[certify] services");

    const gate = runCli(["--changed", "tools/ci/module-certification.manifest.json"]);
    expect(gate.status).toBe(0);
    for (const id of ["services", "gastronomy", "events", "business"]) {
      expect(gate.stdout).toContain(`[certify] ${id}`);
    }
  });

  it("path fora do repo, .. e flag desconhecida reprovam em vez de verde falso", () => {
    for (const args of [
      ["--changed", "../src/modules/professionals/x.ts"],
      ["--changed", "/etc/passwd"],
      ["--al", "--changed", "src/modules/professionals/x.ts"],
      ["--changed"],
    ]) {
      const run = runCli(args);
      expect(run.status, args.join(" ")).toBe(2);
      expect(run.stdout).not.toContain("nada a certificar");
    }
  });

  it("arquivo declarado casa exato, nao por prefixo (.tsx.bak nao seleciona)", () => {
    const run = runCli(["--changed", "src/app/pages/NordesteGastronomia.tsx.bak"]);
    expect(run.status).toBe(0);
    expect(run.stdout).toContain("nada a certificar");
  });

  it("manifest vazio/duplicado e reprovado pela validacao do gate", async () => {
    const gate = await import("../../tools/ci/run-module-certification.mjs" as string);
    expect(() => gate.validateManifest({ modules: [] })).toThrow();
    expect(() => gate.validateManifest({})).toThrow();
    const mod = { id: "x", paths: ["src/x/"], specs: ["src/x/a.spec.ts"] };
    expect(() => gate.validateManifest({ modules: [mod, mod] })).toThrow();
    expect(() =>
      gate.validateManifest({ modules: [{ id: "x", paths: [], specs: ["a"] }] }),
    ).toThrow();
    expect(gate.validateManifest(manifest)).toHaveLength(4);
  });
});
