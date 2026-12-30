import { spawnSync } from "node:child_process";
import {
  mkdirSync,
  mkdtempSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { afterEach, describe, expect, it } from "vitest";

// Onda 289B: validate-ssot-compliance (validate:ssot) aprovava falso-verde
// sem validar nada — crash da varredura caia em `.catch(console.error)`
// com exit 0 (ex.: src/ ausente num checkout parcial), arquivo ilegivel
// era so warning, e src/ vazio (0 arquivos) saia como "100% conforme".
// O validador resolve src/ a partir do cwd, entao o teste roda o script
// real via tsx em fixtures tmp.

const TSX_CLI = resolve(process.cwd(), "node_modules/tsx/dist/cli.mjs");
const VALIDATOR = resolve(
  process.cwd(),
  "tools/architecture/validate-ssot-compliance.ts",
);

const tempDirs: string[] = [];

function fixture(files: Record<string, string>): string {
  const root = mkdtempSync(join(tmpdir(), "ssot-compliance-fail-closed-"));
  tempDirs.push(root);
  for (const [relative, content] of Object.entries(files)) {
    const absolute = join(root, relative);
    mkdirSync(dirname(absolute), { recursive: true });
    writeFileSync(absolute, content);
  }
  return root;
}

function runValidator(cwd: string) {
  const result = spawnSync(
    process.execPath,
    [TSX_CLI, VALIDATOR, `--root=${cwd}`],
    { cwd, encoding: "utf8", timeout: 30_000 },
  );
  return { status: result.status, output: `${result.stdout}\n${result.stderr}` };
}

afterEach(() => {
  for (const dir of tempDirs.splice(0)) {
    rmSync(dir, { recursive: true, force: true });
  }
});

describe("validate-ssot-compliance fail-closed", () => {
  it("falha quando src/ nao existe (crash nao vira verde)", () => {
    const { status, output } = runValidator(fixture({}));
    expect(status).not.toBe(0);
    expect(output).toContain("Nenhum arquivo analisado");
  });

  it("falha com src/ vazio (varredura vacua nao prova conformidade)", () => {
    const root = fixture({});
    mkdirSync(join(root, "src"), { recursive: true });
    const { status } = runValidator(root);
    expect(status).not.toBe(0);
  });

  it("falha quando so ha arquivos pulados (0 analisados)", () => {
    const root = fixture({ "src/foo.test.ts": "export const x = 1;\n" });
    const { status } = runValidator(root);
    expect(status).not.toBe(0);
  });

  it("falha em erro de varredura (symlink quebrado nao e ignorado)", () => {
    const root = fixture({ "src/ok.ts": "export const x = 1;\n" });
    symlinkSync(join(root, "src/nao-existe.ts"), join(root, "src/quebrado.ts"));
    const { status, output } = runValidator(root);
    expect(status).not.toBe(0);
    expect(output).toContain("Erros de varredura");
  });

  it("passa com arquivo limpo analisado", () => {
    const root = fixture({ "src/ok.ts": "export const x = 1;\n" });
    const { status, output } = runValidator(root);
    expect(status).toBe(0);
    expect(output).toContain("Arquivos analisados: 1");
  });

  it("continua falhando em violacao SSOT real", () => {
    const root = fixture({
      "src/ruim.ts": "export const payload = { author_id: profileId };\n",
    });
    const { status } = runValidator(root);
    expect(status).not.toBe(0);
  });
});
