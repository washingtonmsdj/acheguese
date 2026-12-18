import { spawnSync } from "node:child_process";
import {
  mkdirSync,
  mkdtempSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { afterEach, describe, expect, it } from "vitest";

// Onda 290B: validate-docs-structure (validate:docs-structure) aprovava
// falso-verde fora da raiz do repo — diretorio vazio/cwd errado (0
// markdown, sem README/SECURITY/docs) saia "valid", e symlink .md na
// raiz era invisivel (entry.isFile() falso para symlink). O validador
// resolve a raiz pelo cwd, entao o teste roda o script real via tsx em
// fixtures tmp.

const TSX_CLI = resolve(process.cwd(), "node_modules/tsx/dist/cli.mjs");
const VALIDATOR = resolve(
  process.cwd(),
  "tools/architecture/validate-docs-structure.ts",
);

const tempDirs: string[] = [];

function fixture(): string {
  const root = mkdtempSync(join(tmpdir(), "docs-structure-fail-closed-"));
  tempDirs.push(root);
  return root;
}

function validRoot(): string {
  const root = fixture();
  writeFileSync(join(root, "README.md"), "# readme\n");
  writeFileSync(join(root, "SECURITY.md"), "# security\n");
  mkdirSync(join(root, "docs"));
  return root;
}

function runValidator(cwd: string) {
  // Raiz derivada do script (anti cwd-spoof); fixture entra por arg.
  const result = spawnSync(process.execPath, [TSX_CLI, VALIDATOR, cwd], {
    cwd,
    encoding: "utf8",
    timeout: 30_000,
  });
  return { status: result.status, output: `${result.stdout}\n${result.stderr}` };
}

afterEach(() => {
  for (const dir of tempDirs.splice(0)) {
    rmSync(dir, { recursive: true, force: true });
  }
});

describe("validate-docs-structure fail-closed", () => {
  it("falha em diretorio vazio (0 arquivos nao prova estrutura)", () => {
    const { status, output } = runValidator(fixture());
    expect(status).not.toBe(0);
    expect(output).toContain("README.md (canonico ausente");
    expect(output).toContain("docs/ (diretorio canonico ausente");
  });

  it("falha sem SECURITY.md mesmo com README e docs/", () => {
    const root = validRoot();
    rmSync(join(root, "SECURITY.md"));
    const { status, output } = runValidator(root);
    expect(status).not.toBe(0);
    expect(output).toContain("SECURITY.md (canonico ausente");
  });

  it("falha quando docs e arquivo, nao diretorio", () => {
    const root = fixture();
    writeFileSync(join(root, "README.md"), "# readme\n");
    writeFileSync(join(root, "SECURITY.md"), "# security\n");
    writeFileSync(join(root, "docs"), "nao e diretorio\n");
    const { status } = runValidator(root);
    expect(status).not.toBe(0);
  });

  it("falha em symlink .md extra na raiz (bypass do isFile)", () => {
    const root = validRoot();
    symlinkSync(join(root, "README.md"), join(root, "EXTRA.md"));
    const { status, output } = runValidator(root);
    expect(status).not.toBe(0);
    expect(output).toContain("- EXTRA.md");
  });

  it("falha em symlink .md quebrado na raiz", () => {
    const root = validRoot();
    symlinkSync(join(root, "nao-existe.md"), join(root, "QUEBRADO.mdx"));
    const { status, output } = runValidator(root);
    expect(status).not.toBe(0);
    expect(output).toContain("- QUEBRADO.mdx");
  });

  it("falha quando README.md e symlink, nao arquivo regular", () => {
    const root = validRoot();
    rmSync(join(root, "README.md"));
    symlinkSync(join(root, "SECURITY.md"), join(root, "README.md"));
    const { status, output } = runValidator(root);
    expect(status).not.toBe(0);
    expect(output).toContain("README.md (canonico ausente");
  });

  it("continua falhando em markdown extra regular na raiz", () => {
    const root = validRoot();
    writeFileSync(join(root, "NOTAS.md"), "# notas\n");
    const { status, output } = runValidator(root);
    expect(status).not.toBe(0);
    expect(output).toContain("- NOTAS.md");
  });

  it("passa na raiz canonica (README + SECURITY + docs/)", () => {
    const { status, output } = runValidator(validRoot());
    expect(status).toBe(0);
    expect(output).toContain("Root docs structure is valid");
  });
});
