import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { afterEach, describe, expect, it } from "vitest";

// Onda 286B: validate:architecture:incremental (gate de CI em
// ssot-enforcement/security-check/certify-heavy) aprovava sem varrer nada
// (src/ ausente ou vazio -> 0 arquivos -> 0 violacoes -> exit 0) e o
// baseline nao era monotonicamente decrescente: violacao corrigida mantinha
// a chave stale e reintroduzi-la depois passava verde. O validador resolve
// tudo a partir do cwd, entao o teste roda o script real em fixtures tmp.

const VALIDATOR = resolve(
  process.cwd(),
  "tools/architecture/validate-architecture-boundaries-incremental.mjs",
);

const tempDirs: string[] = [];

function fixture(files: Record<string, string>): string {
  const root = mkdtempSync(join(tmpdir(), "boundaries-incremental-"));
  tempDirs.push(root);
  const defaults: Record<string, string> = {
    "docs/audits/architecture-boundaries-incremental-baseline.json":
      JSON.stringify({ total: 0, keys: [] }),
    "docs/audits/module-integration-runtime-allowlist.json": JSON.stringify({
      entries: [],
    }),
  };
  for (const [relative, content] of Object.entries({ ...defaults, ...files })) {
    const absolute = join(root, relative);
    mkdirSync(dirname(absolute), { recursive: true });
    writeFileSync(absolute, content);
  }
  return root;
}

function runValidator(cwd: string) {
  const result = spawnSync(process.execPath, [VALIDATOR], {
    cwd,
    encoding: "utf8",
    timeout: 30_000,
  });
  return { status: result.status, output: `${result.stdout}\n${result.stderr}` };
}

const CLEAN_MODULES = {
  "src/modules/foo/index.ts": "export const foo = 1;\n",
  "src/modules/bar/index.ts": "export const bar = 2;\n",
};

afterEach(() => {
  for (const dir of tempDirs.splice(0)) {
    rmSync(dir, { recursive: true, force: true });
  }
});

describe("validate-architecture-boundaries-incremental fail-closed", () => {
  it("reprova sem src/ em vez de aprovar varredura vazia", () => {
    const root = fixture({});
    const { status, output } = runValidator(root);
    expect(status).not.toBe(0);
    expect(output).toContain("src/ nao encontrado");
  });

  it("reprova com src/ sem nenhum arquivo de codigo", () => {
    const root = fixture({ "src/README.md": "# vazio\n" });
    const { status, output } = runValidator(root);
    expect(status).not.toBe(0);
    expect(output).toContain("varredura vazia nao aprova");
  });

  it("reprova com src/ sem src/modules", () => {
    const root = fixture({ "src/app.ts": "export const app = 1;\n" });
    const { status, output } = runValidator(root);
    expect(status).not.toBe(0);
    expect(output).toContain("src/modules nao encontrado");
  });

  it("aprova fixture limpa e reporta arquivos varridos", () => {
    const root = fixture(CLEAN_MODULES);
    const { status, output } = runValidator(root);
    expect(status).toBe(0);
    expect(output).toContain("2 arquivos varridos");
  });

  it("reprova baseline stale (violacao corrigida nao guarda vaga)", () => {
    const root = fixture({
      ...CLEAN_MODULES,
      "docs/audits/architecture-boundaries-incremental-baseline.json":
        JSON.stringify({
          total: 1,
          keys: [
            "cross-module-import|src/modules/foo/x.ts|Import cruzado entre modulos: foo -> bar.",
          ],
        }),
    });
    const { status, output } = runValidator(root);
    expect(status).not.toBe(0);
    expect(output).toContain("Baseline incremental stale");
    expect(output).toContain("--update-baseline");
  });

  it("reprova baseline malformado (total divergente de keys)", () => {
    const root = fixture({
      ...CLEAN_MODULES,
      "docs/audits/architecture-boundaries-incremental-baseline.json":
        JSON.stringify({ total: 3, keys: [] }),
    });
    const { status, output } = runValidator(root);
    expect(status).not.toBe(0);
    expect(output).toContain("Baseline incremental invalido");
  });

  it("continua reprovando violacao nova fora do baseline", () => {
    const root = fixture({
      ...CLEAN_MODULES,
      "src/modules/foo/uses-bar.ts":
        'import { bar } from "@/modules/bar";\nexport const usesBar = bar;\n',
    });
    const { status, output } = runValidator(root);
    expect(status).not.toBe(0);
    expect(output).toContain("cross-module-import");
  });
});
