import { existsSync, readFileSync } from "node:fs";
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
});
